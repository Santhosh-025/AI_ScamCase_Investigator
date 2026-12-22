import { and, desc, eq, sql } from 'drizzle-orm';
import type { CaseStatus, CaseSummaryDTO, CaseVerdict, NextStepItem } from '@scamcase/shared';
import { db, pool } from '../db/pool';
import { cases } from '../db/schema';

export interface CaseRow {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: string;
  isArchived: boolean;
  riskScore: number | null;
  verdict: string;
  summary: string | null;
  nextStepsJson: NextStepItem[];
  createdAt: Date;
  updatedAt: Date;
}

export function toCaseSummaryDTO(
  row: CaseRow,
  counts?: { evidenceCount?: number; signalCount?: number }
): CaseSummaryDTO {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    description: row.description,
    status: row.status as CaseStatus,
    isArchived: row.isArchived,
    riskScore: row.riskScore,
    verdict: row.verdict as CaseVerdict,
    summary: row.summary,
    nextSteps: Array.isArray(row.nextStepsJson) ? row.nextStepsJson : [],
    evidenceCount: counts?.evidenceCount,
    signalCount: counts?.signalCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const caseRepository = {
  async listByUser(userId: string, includeArchived = false): Promise<CaseSummaryDTO[]> {
    const result = await pool.query<{
      id: string;
      user_id: string;
      title: string;
      description: string;
      status: string;
      is_archived: boolean;
      risk_score: number | null;
      verdict: string;
      summary: string | null;
      next_steps_json: NextStepItem[];
      created_at: Date;
      updated_at: Date;
      evidence_count: string;
      signal_count: string;
    }>(
      `SELECT
         c.*,
         (SELECT COUNT(*) FROM evidence_items e WHERE e.case_id = c.id) AS evidence_count,
         (SELECT COUNT(*) FROM suspicious_signals s WHERE s.case_id = c.id) AS signal_count
       FROM cases c
       WHERE c.user_id = $1
         AND ($2::boolean = TRUE OR c.is_archived = FALSE)
       ORDER BY c.updated_at DESC`,
      [userId, includeArchived]
    );

    return result.rows.map((r) =>
      toCaseSummaryDTO(
        {
          id: r.id,
          userId: r.user_id,
          title: r.title,
          description: r.description,
          status: r.status,
          isArchived: r.is_archived,
          riskScore: r.risk_score,
          verdict: r.verdict,
          summary: r.summary,
          nextStepsJson: r.next_steps_json,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        },
        {
          evidenceCount: Number(r.evidence_count),
          signalCount: Number(r.signal_count),
        }
      )
    );
  },

  async findByIdAndUser(caseId: string, userId: string): Promise<CaseRow | null> {
    const rows = await db
      .select()
      .from(cases)
      .where(and(eq(cases.id, caseId), eq(cases.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  },

  async create(input: {
    userId: string;
    title: string;
    description: string;
  }): Promise<CaseRow> {
    const rows = await db
      .insert(cases)
      .values({
        userId: input.userId,
        title: input.title,
        description: input.description,
        status: 'open',
        verdict: 'pending',
      })
      .returning();
    return rows[0]!;
  },

  async update(
    caseId: string,
    userId: string,
    patch: {
      title?: string;
      description?: string;
      status?: CaseStatus;
      isArchived?: boolean;
    }
  ): Promise<CaseRow | null> {
    const rows = await db
      .update(cases)
      .set({
        ...patch,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(cases.id, caseId), eq(cases.userId, userId)))
      .returning();
    return rows[0] ?? null;
  },

  async updateAnalysisResult(
    caseId: string,
    result: {
      status: CaseStatus;
      riskScore: number;
      verdict: CaseVerdict;
      summary: string;
      nextSteps: NextStepItem[];
    }
  ): Promise<CaseRow | null> {
    const rows = await db
      .update(cases)
      .set({
        status: result.status,
        riskScore: result.riskScore,
        verdict: result.verdict,
        summary: result.summary,
        nextStepsJson: result.nextSteps,
        updatedAt: sql`NOW()`,
      })
      .where(eq(cases.id, caseId))
      .returning();
    return rows[0] ?? null;
  },

  async deleteById(caseId: string, userId: string): Promise<boolean> {
    const rows = await db
      .delete(cases)
      .where(and(eq(cases.id, caseId), eq(cases.userId, userId)))
      .returning({ id: cases.id });
    return rows.length > 0;
  },

  async touchUpdatedAt(caseId: string): Promise<void> {
    await db
      .update(cases)
      .set({ updatedAt: sql`NOW()` })
      .where(eq(cases.id, caseId));
  },
};
