import { and, eq } from 'drizzle-orm';
import type { EvidenceItemDTO, EvidenceType, ExtractedEntities } from '@scamcase/shared';
import { db, pool } from '../db/pool';
import { evidenceItems } from '../db/schema';

export interface SimilarEvidencePair {
  sourceId: string;
  targetId: string;
  cosineSimilarity: number;
}

export const evidenceRepository = {
  async listByCaseTimeline(caseId: string): Promise<EvidenceItemDTO[]> {
    const result = await pool.query<{
      id: string;
      case_id: string;
      type: EvidenceType;
      raw_content: string | null;
      file_url: string | null;
      extracted_text: string | null;
      extracted_entities_json: ExtractedEntities;
      event_timestamp: Date | null;
      has_embedding: boolean;
      created_at: Date;
    }>(
      `SELECT
         id,
         case_id,
         type,
         raw_content,
         file_url,
         extracted_text,
         extracted_entities_json,
         event_timestamp,
         (embedding IS NOT NULL) AS has_embedding,
         created_at
       FROM evidence_items
       WHERE case_id = $1
       ORDER BY COALESCE(event_timestamp, created_at) ASC, created_at ASC`,
      [caseId]
    );

    return result.rows.map((r) => ({
      id: r.id,
      caseId: r.case_id,
      type: r.type,
      rawContent: r.raw_content,
      fileUrl: r.file_url,
      extractedText: r.extracted_text,
      extractedEntities: r.extracted_entities_json,
      eventTimestamp: r.event_timestamp ? r.event_timestamp.toISOString() : null,
      hasEmbedding: r.has_embedding,
      createdAt: r.created_at.toISOString(),
    }));
  },

  async findByIdAndCase(evidenceId: string, caseId: string): Promise<EvidenceItemDTO | null> {
    const result = await pool.query<{
      id: string;
      case_id: string;
      type: EvidenceType;
      raw_content: string | null;
      file_url: string | null;
      extracted_text: string | null;
      extracted_entities_json: ExtractedEntities;
      event_timestamp: Date | null;
      has_embedding: boolean;
      created_at: Date;
    }>(
      `SELECT
         id,
         case_id,
         type,
         raw_content,
         file_url,
         extracted_text,
         extracted_entities_json,
         event_timestamp,
         (embedding IS NOT NULL) AS has_embedding,
         created_at
       FROM evidence_items
       WHERE id = $1 AND case_id = $2
       LIMIT 1`,
      [evidenceId, caseId]
    );

    const r = result.rows[0];
    if (!r) return null;

    return {
      id: r.id,
      caseId: r.case_id,
      type: r.type,
      rawContent: r.raw_content,
      fileUrl: r.file_url,
      extractedText: r.extracted_text,
      extractedEntities: r.extracted_entities_json,
      eventTimestamp: r.event_timestamp ? r.event_timestamp.toISOString() : null,
      hasEmbedding: r.has_embedding,
      createdAt: r.created_at.toISOString(),
    };
  },

  async create(input: {
    caseId: string;
    type: EvidenceType;
    rawContent: string | null;
    fileUrl: string | null;
    extractedText: string | null;
    extractedEntities: ExtractedEntities;
    eventTimestamp: Date | null;
    embedding: number[] | null;
  }): Promise<EvidenceItemDTO> {
    const rows = await db
      .insert(evidenceItems)
      .values({
        caseId: input.caseId,
        type: input.type,
        rawContent: input.rawContent,
        fileUrl: input.fileUrl,
        extractedText: input.extractedText,
        extractedEntitiesJson: input.extractedEntities,
        eventTimestamp: input.eventTimestamp,
        embedding: input.embedding,
      })
      .returning();

    const row = rows[0]!;
    return {
      id: row.id,
      caseId: row.caseId,
      type: row.type as EvidenceType,
      rawContent: row.rawContent,
      fileUrl: row.fileUrl,
      extractedText: row.extractedText,
      extractedEntities: row.extractedEntitiesJson,
      eventTimestamp: row.eventTimestamp ? row.eventTimestamp.toISOString() : null,
      hasEmbedding: Array.isArray(row.embedding) && row.embedding.length === 1536,
      createdAt: row.createdAt.toISOString(),
    };
  },

  async updateExtractionAndEmbedding(
    evidenceId: string,
    patch: {
      extractedText?: string | null;
      extractedEntities?: ExtractedEntities;
      eventTimestamp?: Date | null;
      embedding?: number[] | null;
    }
  ): Promise<void> {
    await db
      .update(evidenceItems)
      .set({
        ...(patch.extractedText !== undefined ? { extractedText: patch.extractedText } : {}),
        ...(patch.extractedEntities !== undefined
          ? { extractedEntitiesJson: patch.extractedEntities }
          : {}),
        ...(patch.eventTimestamp !== undefined ? { eventTimestamp: patch.eventTimestamp } : {}),
        ...(patch.embedding !== undefined ? { embedding: patch.embedding } : {}),
      })
      .where(eq(evidenceItems.id, evidenceId));
  },

  async deleteByIdAndCase(evidenceId: string, caseId: string): Promise<boolean> {
    const rows = await db
      .delete(evidenceItems)
      .where(and(eq(evidenceItems.id, evidenceId), eq(evidenceItems.caseId, caseId)))
      .returning({ id: evidenceItems.id });
    return rows.length > 0;
  },

  /**
   * Uses PostgreSQL pgvector cosine distance (<=>) to cross-reference all embedded
   * evidence items within the case and return semantically related pairs.
   */
  async findSimilarEvidencePairs(
    caseId: string,
    minSimilarity = 0.25,
    limit = 20
  ): Promise<SimilarEvidencePair[]> {
    const result = await pool.query<{
      source_id: string;
      target_id: string;
      similarity: number;
    }>(
      `SELECT
         a.id AS source_id,
         b.id AS target_id,
         (1 - (a.embedding <=> b.embedding))::float8 AS similarity
       FROM evidence_items a
       JOIN evidence_items b
         ON a.case_id = b.case_id
        AND a.id < b.id
       WHERE a.case_id = $1
         AND a.embedding IS NOT NULL
         AND b.embedding IS NOT NULL
         AND (1 - (a.embedding <=> b.embedding)) >= $2
       ORDER BY similarity DESC
       LIMIT $3`,
      [caseId, minSimilarity, limit]
    );

    return result.rows.map((r) => ({
      sourceId: r.source_id,
      targetId: r.target_id,
      cosineSimilarity: Number(r.similarity.toFixed(4)),
    }));
  },

  /**
   * Finds nearest neighbors in the case for a given query embedding vector.
   */
  async searchSimilarByEmbedding(
    caseId: string,
    queryEmbedding: number[],
    limit = 5
  ): Promise<Array<{ id: string; type: EvidenceType; extractedText: string | null; similarity: number }>> {
    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    const result = await pool.query<{
      id: string;
      type: EvidenceType;
      extracted_text: string | null;
      similarity: number;
    }>(
      `SELECT
         id,
         type,
         extracted_text,
         (1 - (embedding <=> $2::vector))::float8 AS similarity
       FROM evidence_items
       WHERE case_id = $1
         AND embedding IS NOT NULL
       ORDER BY embedding <=> $2::vector ASC
       LIMIT $3`,
      [caseId, vectorLiteral, limit]
    );

    return result.rows.map((r) => ({
      id: r.id,
      type: r.type,
      extractedText: r.extracted_text,
      similarity: Number(r.similarity.toFixed(4)),
    }));
  },
};
