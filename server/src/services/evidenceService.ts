import type {
  EvidenceItemDTO,
  EvidenceType,
  ExtractedEntities,
  UrlCheckDTO,
} from '@scamcase/shared';
import { BadRequestError, NotFoundError } from '../middleware/errorHandler';
import { verifyFileMagicBytes } from '../middleware/upload';
import { caseRepository } from '../repositories/caseRepository';
import { evidenceRepository } from '../repositories/evidenceRepository';
import { urlCheckRepository } from '../repositories/urlCheckRepository';
import { llmClient } from './ai/llmClient';
import {
  extractDeterministicEntities,
  extractTextFromUploadedFile,
  mergeExtractedEntities,
} from './documentExtractor';
import { storageService } from './storageService';
import { runFullUrlCheck } from './tools/urlSafetyChecker';

function resolveTimestamp(
  explicitIso: string | null | undefined,
  entities: ExtractedEntities
): Date | null {
  const candidate = explicitIso ?? entities.eventTimestamp;
  if (!candidate) return null;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const evidenceService = {
  async addTextEvidence(
    caseId: string,
    userId: string,
    input: {
      type: EvidenceType;
      rawContent: string;
      eventTimestamp?: string | null;
    }
  ): Promise<{ evidence: EvidenceItemDTO; urlChecks: UrlCheckDTO[] }> {
    const ownerCase = await caseRepository.findByIdAndUser(caseId, userId);
    if (!ownerCase) {
      throw new NotFoundError('Investigation case not found.');
    }

    const deterministicEntities = extractDeterministicEntities(input.rawContent);
    let extractedText = input.rawContent;
    let entities = deterministicEntities;
    let embedding: number[] | null = null;

    if (llmClient.isConfigured()) {
      try {
        const aiResult = await llmClient.extractMultimodalEvidence({
          evidenceType: input.type,
          textContent: input.rawContent,
        });
        extractedText = aiResult.extractedText || input.rawContent;
        entities = mergeExtractedEntities(aiResult.entities, deterministicEntities);
      } catch (err) {
        console.warn('[evidenceService] LLM entity extraction fallback to deterministic:', err);
      }

      try {
        embedding = await llmClient.embedText(extractedText);
      } catch (err) {
        console.warn('[evidenceService] Embedding generation skipped:', err);
      }
    }

    const created = await evidenceRepository.create({
      caseId,
      type: input.type,
      rawContent: input.rawContent,
      fileUrl: null,
      extractedText,
      extractedEntities: entities,
      eventTimestamp: resolveTimestamp(input.eventTimestamp, entities),
      embedding,
    });

    await caseRepository.touchUpdatedAt(caseId);

    const newUrlChecks = await this.runQuickUrlChecksForEvidence(caseId, created);
    return { evidence: created, urlChecks: newUrlChecks };
  },

  async addFileEvidence(
    caseId: string,
    userId: string,
    input: {
      type?: EvidenceType;
      eventTimestamp?: string | null;
      captionText?: string;
      file: Express.Multer.File;
    }
  ): Promise<{ evidence: EvidenceItemDTO; urlChecks: UrlCheckDTO[] }> {
    const ownerCase = await caseRepository.findByIdAndUser(caseId, userId);
    if (!ownerCase) {
      throw new NotFoundError('Investigation case not found.');
    }

    if (!verifyFileMagicBytes(input.file.buffer, input.file.mimetype)) {
      throw new BadRequestError(
        'Uploaded file content does not match its declared file type.'
      );
    }

    const inferredType: EvidenceType =
      input.type ??
      (input.file.mimetype === 'application/pdf'
        ? 'invoice'
        : input.file.mimetype.startsWith('image/')
          ? 'screenshot'
          : 'chat');

    const stored = await storageService.save({
      caseId,
      originalName: input.file.originalname,
      mimeType: input.file.mimetype,
      buffer: input.file.buffer,
    });

    const parsedDoc = await extractTextFromUploadedFile(
      input.file.buffer,
      input.file.mimetype
    );
    const combinedSeedText = [input.captionText, parsedDoc.text]
      .filter(Boolean)
      .join('\n\n')
      .trim();

    const deterministicEntities = extractDeterministicEntities(combinedSeedText);
    let extractedText: string | null = combinedSeedText || null;
    let entities = deterministicEntities;
    let embedding: number[] | null = null;

    if (llmClient.isConfigured()) {
      try {
        const aiResult = await llmClient.extractMultimodalEvidence({
          evidenceType: inferredType,
          textContent: combinedSeedText || null,
          imageBuffer: parsedDoc.isImage ? input.file.buffer : undefined,
          imageMimeType: parsedDoc.isImage ? input.file.mimetype : undefined,
        });
        extractedText = aiResult.extractedText || extractedText;
        const postDeterministic = extractDeterministicEntities(extractedText ?? '');
        entities = mergeExtractedEntities(aiResult.entities, postDeterministic);
      } catch (err) {
        console.warn('[evidenceService] Multimodal LLM extraction failed:', err);
      }

      if (extractedText) {
        try {
          embedding = await llmClient.embedText(extractedText);
        } catch (err) {
          console.warn('[evidenceService] Embedding generation failed:', err);
        }
      }
    }

    const created = await evidenceRepository.create({
      caseId,
      type: inferredType,
      rawContent: input.captionText || input.file.originalname,
      fileUrl: stored.fileUrl,
      extractedText,
      extractedEntities: entities,
      eventTimestamp: resolveTimestamp(input.eventTimestamp, entities),
      embedding,
    });

    await caseRepository.touchUpdatedAt(caseId);
    const newUrlChecks = await this.runQuickUrlChecksForEvidence(caseId, created);
    return { evidence: created, urlChecks: newUrlChecks };
  },

  async runQuickUrlChecksForEvidence(
    caseId: string,
    evidence: EvidenceItemDTO
  ): Promise<UrlCheckDTO[]> {
    const urls = evidence.extractedEntities.urls;
    if (urls.length === 0) return [];

    const existing = await urlCheckRepository.listByCase(caseId);
    const existingSet = new Set(existing.map((c) => c.url));
    const newlyChecked: Array<{
      evidenceId: string | null;
      url: string;
      domain: string;
      isSuspicious: boolean;
      findings: UrlCheckDTO['findings'];
    }> = [];

    for (const u of urls) {
      if (existingSet.has(u)) continue;
      try {
        const res = await runFullUrlCheck(u, evidence.extractedEntities.claimedBrands);
        newlyChecked.push({
          evidenceId: evidence.id,
          url: res.findings.normalizedUrl,
          domain: res.domain,
          isSuspicious: res.isSuspicious,
          findings: res.findings,
        });
      } catch {
        // Ignore malformed URLs during quick check
      }
    }

    if (newlyChecked.length === 0) return existing;

    const merged = [
      ...existing.map((e) => ({
        evidenceId: e.evidenceId,
        url: e.url,
        domain: e.domain,
        isSuspicious: e.isSuspicious,
        findings: e.findings,
      })),
      ...newlyChecked,
    ];
    return urlCheckRepository.replaceForCase(caseId, merged);
  },

  async deleteEvidence(caseId: string, evidenceId: string, userId: string): Promise<void> {
    const ownerCase = await caseRepository.findByIdAndUser(caseId, userId);
    if (!ownerCase) {
      throw new NotFoundError('Investigation case not found.');
    }

    const found = await evidenceRepository.findByIdAndCase(evidenceId, caseId);
    if (!found) {
      throw new NotFoundError('Evidence item not found.');
    }

    if (found.fileUrl) {
      await storageService.remove(found.fileUrl);
    }

    await evidenceRepository.deleteByIdAndCase(evidenceId, caseId);
    await caseRepository.touchUpdatedAt(caseId);
  },
};
