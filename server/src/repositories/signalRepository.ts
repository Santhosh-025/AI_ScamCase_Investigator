import { asc, eq } from 'drizzle-orm';
import type {
  SignalSeverity,
  SuspiciousSignalDTO,
  SuspiciousSignalDraft,
} from '@scamcase/shared';
import { db } from '../db/pool';
import { suspiciousSignals } from '../db/schema';

export const signalRepository = {
  async listByCase(caseId: string): Promise<SuspiciousSignalDTO[]> {
    const rows = await db
      .select()
      .from(suspiciousSignals)
      .where(eq(suspiciousSignals.caseId, caseId))
      .orderBy(asc(suspiciousSignals.createdAt));

    return rows.map((r) => ({
      id: r.id,
      caseId: r.caseId,
      severity: r.severity as SignalSeverity,
      category: r.category,
      title: r.title,
      explanation: r.explanation,
      evidenceIds: Array.isArray(r.evidenceIdsJson) ? r.evidenceIdsJson : [],
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async replaceForCase(
    caseId: string,
    drafts: SuspiciousSignalDraft[]
  ): Promise<SuspiciousSignalDTO[]> {
    await db.delete(suspiciousSignals).where(eq(suspiciousSignals.caseId, caseId));

    if (drafts.length === 0) {
      return [];
    }

    const inserted = await db
      .insert(suspiciousSignals)
      .values(
        drafts.map((d) => ({
          caseId,
          severity: d.severity,
          category: d.category,
          title: d.title,
          explanation: d.explanation,
          evidenceIdsJson: d.linkedEvidenceIds,
        }))
      )
      .returning();

    return inserted.map((r) => ({
      id: r.id,
      caseId: r.caseId,
      severity: r.severity as SignalSeverity,
      category: r.category,
      title: r.title,
      explanation: r.explanation,
      evidenceIds: Array.isArray(r.evidenceIdsJson) ? r.evidenceIdsJson : [],
      createdAt: r.createdAt.toISOString(),
    }));
  },
};
