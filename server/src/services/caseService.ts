import type { CaseDetailDTO, CaseStatus, CaseSummaryDTO } from '@scamcase/shared';
import { NotFoundError } from '../middleware/errorHandler';
import { analysisRunRepository } from '../repositories/analysisRunRepository';
import { caseRepository, toCaseSummaryDTO } from '../repositories/caseRepository';
import { evidenceRepository } from '../repositories/evidenceRepository';
import { signalRepository } from '../repositories/signalRepository';
import { urlCheckRepository } from '../repositories/urlCheckRepository';

export const caseService = {
  async listCases(userId: string, includeArchived = false): Promise<CaseSummaryDTO[]> {
    return caseRepository.listByUser(userId, includeArchived);
  },

  async createCase(
    userId: string,
    input: { title: string; description: string }
  ): Promise<CaseSummaryDTO> {
    const created = await caseRepository.create({
      userId,
      title: input.title,
      description: input.description,
    });
    return toCaseSummaryDTO(created, { evidenceCount: 0, signalCount: 0 });
  },

  async getCaseDetail(caseId: string, userId: string): Promise<CaseDetailDTO> {
    const found = await caseRepository.findByIdAndUser(caseId, userId);
    if (!found) {
      throw new NotFoundError('Investigation case not found.');
    }

    const [evidenceItems, suspiciousSignals, urlChecks, analysisRuns] = await Promise.all([
      evidenceRepository.listByCaseTimeline(caseId),
      signalRepository.listByCase(caseId),
      urlCheckRepository.listByCase(caseId),
      analysisRunRepository.listByCase(caseId),
    ]);

    return {
      ...toCaseSummaryDTO(found, {
        evidenceCount: evidenceItems.length,
        signalCount: suspiciousSignals.length,
      }),
      evidenceItems,
      suspiciousSignals,
      urlChecks,
      analysisRuns,
    };
  },

  async updateCase(
    caseId: string,
    userId: string,
    patch: {
      title?: string;
      description?: string;
      status?: CaseStatus;
      isArchived?: boolean;
    }
  ): Promise<CaseSummaryDTO> {
    const updated = await caseRepository.update(caseId, userId, patch);
    if (!updated) {
      throw new NotFoundError('Investigation case not found.');
    }
    return toCaseSummaryDTO(updated);
  },

  async deleteCase(caseId: string, userId: string): Promise<void> {
    const deleted = await caseRepository.deleteById(caseId, userId);
    if (!deleted) {
      throw new NotFoundError('Investigation case not found.');
    }
  },
};
