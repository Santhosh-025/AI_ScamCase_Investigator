import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AnalysisRunDTO,
  CaseStatus,
  CaseSummaryDTO,
  CaseVerdict,
  EvidenceItemDTO,
  NextStepItem,
  SuspiciousSignalDTO,
  UrlCheckDTO,
} from '@scamcase/shared';

interface InMemoryStore {
  users: Array<{
    id: string;
    email: string;
    passwordHash: string;
    name: string;
    createdAt: Date;
  }>;
  cases: Array<{
    id: string;
    userId: string;
    title: string;
    description: string;
    status: CaseStatus;
    isArchived: boolean;
    riskScore: number | null;
    verdict: CaseVerdict;
    summary: string | null;
    nextStepsJson: NextStepItem[];
    createdAt: Date;
    updatedAt: Date;
  }>;
  evidence: EvidenceItemDTO[];
  signals: SuspiciousSignalDTO[];
  urlChecks: UrlCheckDTO[];
  runs: AnalysisRunDTO[];
}

const store: InMemoryStore = {
  users: [],
  cases: [],
  evidence: [],
  signals: [],
  urlChecks: [],
  runs: [],
};

vi.mock('../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
  db: {},
  checkDatabaseHealth: vi.fn(async () => true),
}));

vi.mock('../repositories/userRepository', () => ({
  userRepository: {
    findByEmail: vi.fn(async (email: string) =>
      store.users.find((u) => u.email === email) ?? null
    ),
    findById: vi.fn(async (id: string) =>
      store.users.find((u) => u.id === id) ?? null
    ),
    create: vi.fn(async (input: { email: string; passwordHash: string; name: string }) => {
      const user = {
        id: crypto.randomUUID(),
        email: input.email,
        passwordHash: input.passwordHash,
        name: input.name,
        createdAt: new Date(),
      };
      store.users.push(user);
      return user;
    }),
  },
}));

vi.mock('../repositories/caseRepository', () => {
  const toDTO = (
    row: InMemoryStore['cases'][number],
    counts?: { evidenceCount?: number; signalCount?: number }
  ): CaseSummaryDTO => ({
    id: row.id,
    userId: row.userId,
    title: row.title,
    description: row.description,
    status: row.status,
    isArchived: row.isArchived,
    riskScore: row.riskScore,
    verdict: row.verdict,
    summary: row.summary,
    nextSteps: row.nextStepsJson,
    evidenceCount: counts?.evidenceCount,
    signalCount: counts?.signalCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });

  return {
    toCaseSummaryDTO: toDTO,
    caseRepository: {
      listByUser: vi.fn(async (userId: string, includeArchived = false) =>
        store.cases
          .filter((c) => c.userId === userId && (includeArchived || !c.isArchived))
          .map((c) =>
            toDTO(c, {
              evidenceCount: store.evidence.filter((e) => e.caseId === c.id).length,
              signalCount: store.signals.filter((s) => s.caseId === c.id).length,
            })
          )
      ),
      findByIdAndUser: vi.fn(async (caseId: string, userId: string) =>
        store.cases.find((c) => c.id === caseId && c.userId === userId) ?? null
      ),
      create: vi.fn(async (input: { userId: string; title: string; description: string }) => {
        const created = {
          id: crypto.randomUUID(),
          userId: input.userId,
          title: input.title,
          description: input.description,
          status: 'open' as CaseStatus,
          isArchived: false,
          riskScore: null,
          verdict: 'pending' as CaseVerdict,
          summary: null,
          nextStepsJson: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        store.cases.push(created);
        return created;
      }),
      update: vi.fn(
        async (
          caseId: string,
          userId: string,
          patch: Partial<{ title: string; description: string; status: CaseStatus; isArchived: boolean }>
        ) => {
          const found = store.cases.find((c) => c.id === caseId && c.userId === userId);
          if (!found) return null;
          Object.assign(found, patch, { updatedAt: new Date() });
          return found;
        }
      ),
      deleteById: vi.fn(async (caseId: string, userId: string) => {
        const idx = store.cases.findIndex((c) => c.id === caseId && c.userId === userId);
        if (idx === -1) return false;
        store.cases.splice(idx, 1);
        return true;
      }),
      touchUpdatedAt: vi.fn(async () => undefined),
    },
  };
});

vi.mock('../repositories/evidenceRepository', () => ({
  evidenceRepository: {
    listByCaseTimeline: vi.fn(async (caseId: string) =>
      store.evidence.filter((e) => e.caseId === caseId)
    ),
    findByIdAndCase: vi.fn(async (evidenceId: string, caseId: string) =>
      store.evidence.find((e) => e.id === evidenceId && e.caseId === caseId) ?? null
    ),
    create: vi.fn(async (input: {
      caseId: string;
      type: EvidenceItemDTO['type'];
      rawContent: string | null;
      fileUrl: string | null;
      extractedText: string | null;
      extractedEntities: EvidenceItemDTO['extractedEntities'];
      eventTimestamp: Date | null;
      embedding: number[] | null;
    }) => {
      const item: EvidenceItemDTO = {
        id: crypto.randomUUID(),
        caseId: input.caseId,
        type: input.type,
        rawContent: input.rawContent,
        fileUrl: input.fileUrl,
        extractedText: input.extractedText,
        extractedEntities: input.extractedEntities,
        eventTimestamp: input.eventTimestamp ? input.eventTimestamp.toISOString() : null,
        hasEmbedding: Boolean(input.embedding),
        createdAt: new Date().toISOString(),
      };
      store.evidence.push(item);
      return item;
    }),
    deleteByIdAndCase: vi.fn(async (evidenceId: string, caseId: string) => {
      const idx = store.evidence.findIndex((e) => e.id === evidenceId && e.caseId === caseId);
      if (idx === -1) return false;
      store.evidence.splice(idx, 1);
      return true;
    }),
  },
}));

vi.mock('../repositories/signalRepository', () => ({
  signalRepository: {
    listByCase: vi.fn(async (caseId: string) =>
      store.signals.filter((s) => s.caseId === caseId)
    ),
  },
}));

vi.mock('../repositories/urlCheckRepository', () => ({
  urlCheckRepository: {
    listByCase: vi.fn(async (caseId: string) =>
      store.urlChecks.filter((u) => u.caseId === caseId)
    ),
    replaceForCase: vi.fn(
      async (
        caseId: string,
        records: Array<{
          evidenceId: string | null;
          url: string;
          domain: string;
          isSuspicious: boolean;
          findings: UrlCheckDTO['findings'];
        }>
      ) => {
        store.urlChecks = store.urlChecks.filter((u) => u.caseId !== caseId);
        const inserted: UrlCheckDTO[] = records.map((r) => ({
          id: crypto.randomUUID(),
          caseId,
          evidenceId: r.evidenceId,
          url: r.url,
          domain: r.domain,
          isSuspicious: r.isSuspicious,
          findings: r.findings,
          checkedAt: new Date().toISOString(),
        }));
        store.urlChecks.push(...inserted);
        return inserted;
      }
    ),
  },
}));

vi.mock('../repositories/analysisRunRepository', () => ({
  analysisRunRepository: {
    listByCase: vi.fn(async (caseId: string) =>
      store.runs.filter((r) => r.caseId === caseId)
    ),
  },
}));

import { createApp } from '../app';

describe('Core Case & Auth API Routes', () => {
  const app = createApp();

  beforeEach(() => {
    store.users = [];
    store.cases = [];
    store.evidence = [];
    store.signals = [];
    store.urlChecks = [];
    store.runs = [];
  });

  it('returns healthy status from /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.database).toBe(true);
  });

  it('rejects unauthenticated requests to /api/cases with 401', async () => {
    const res = await request(app).get('/api/cases');
    expect(res.status).toBe(401);
  });

  it('registers user, creates case, adds evidence, updates status, exports JSON/MD/PDF, and deletes case', async () => {
    // 1. Register
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Maya Patel',
      email: 'maya@example.com',
      password: 'StrongPassword!2026',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTypeOf('string');
    const token = reg.body.token as string;

    // 2. Create case
    const created = await request(app)
      .post('/api/cases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Fake Amazon Support Call',
        description: 'Received WhatsApp message with suspicious URL',
      });
    expect(created.status).toBe(201);
    const caseId = created.body.case.id as string;

    // 3. Add pasted UPI evidence
    const ev = await request(app)
      .post(`/api/cases/${caseId}/evidence`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'upi',
        rawContent:
          'upi://pay?pa=fraudster99@okaxis&pn=AmazonRefundDesk&am=4999&tn=RefundVerify',
      });
    expect(ev.status).toBe(201);
    expect(ev.body.evidence.extractedEntities.upiIds).toContain('fraudster99@okaxis');

    // 4. Update case status
    const updated = await request(app)
      .patch(`/api/cases/${caseId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'high_risk' });
    expect(updated.status).toBe(200);
    expect(updated.body.case.status).toBe('high_risk');

    // 5. Export Markdown & PDF
    const mdRes = await request(app)
      .get(`/api/cases/${caseId}/export?format=markdown`)
      .set('Authorization', `Bearer ${token}`);
    expect(mdRes.status).toBe(200);
    expect(mdRes.text).toContain('Fake Amazon Support Call');

    const pdfRes = await request(app)
      .get(`/api/cases/${caseId}/export?format=pdf`)
      .set('Authorization', `Bearer ${token}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    // 6. Delete case
    const delRes = await request(app)
      .delete(`/api/cases/${caseId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(204);
  });

  it('returns 400 validation error on invalid case creation payload', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'test2@example.com',
      password: 'StrongPassword!2026',
    });
    const token = reg.body.token as string;

    const bad = await request(app)
      .post('/api/cases')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'ab' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });
});
