import { desc, eq } from 'drizzle-orm';
import type { UrlCheckDTO, UrlCheckFindings } from '@scamcase/shared';
import { db } from '../db/pool';
import { urlChecks } from '../db/schema';

export const urlCheckRepository = {
  async listByCase(caseId: string): Promise<UrlCheckDTO[]> {
    const rows = await db
      .select()
      .from(urlChecks)
      .where(eq(urlChecks.caseId, caseId))
      .orderBy(desc(urlChecks.checkedAt));

    return rows.map((r) => ({
      id: r.id,
      caseId: r.caseId,
      evidenceId: r.evidenceId,
      url: r.url,
      domain: r.domain,
      isSuspicious: r.isSuspicious,
      findings: r.findingsJson,
      checkedAt: r.checkedAt.toISOString(),
    }));
  },

  async replaceForCase(
    caseId: string,
    records: Array<{
      evidenceId: string | null;
      url: string;
      domain: string;
      isSuspicious: boolean;
      findings: UrlCheckFindings;
    }>
  ): Promise<UrlCheckDTO[]> {
    await db.delete(urlChecks).where(eq(urlChecks.caseId, caseId));

    if (records.length === 0) {
      return [];
    }

    const inserted = await db
      .insert(urlChecks)
      .values(
        records.map((rec) => ({
          caseId,
          evidenceId: rec.evidenceId,
          url: rec.url,
          domain: rec.domain,
          isSuspicious: rec.isSuspicious,
          findingsJson: rec.findings,
        }))
      )
      .returning();

    return inserted.map((r) => ({
      id: r.id,
      caseId: r.caseId,
      evidenceId: r.evidenceId,
      url: r.url,
      domain: r.domain,
      isSuspicious: r.isSuspicious,
      findings: r.findingsJson,
      checkedAt: r.checkedAt.toISOString(),
    }));
  },
};
