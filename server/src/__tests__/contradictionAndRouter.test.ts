import { describe, expect, it } from 'vitest';
import type { EvidenceItemDTO } from '@scamcase/shared';
import { detectCrossEvidenceContradictions } from '../services/ai/contradictionDetector';
import { buildDeterministicRoutingPlan } from '../services/ai/router';

function makeEvidence(overrides: Partial<EvidenceItemDTO>): EvidenceItemDTO {
  return {
    id: overrides.id ?? '00000000-0000-0000-0000-000000000001',
    caseId: '00000000-0000-0000-0000-000000000099',
    type: overrides.type ?? 'chat',
    rawContent: overrides.rawContent ?? '',
    fileUrl: null,
    extractedText: overrides.extractedText ?? overrides.rawContent ?? '',
    extractedEntities: overrides.extractedEntities ?? {
      names: [],
      claimedBrands: [],
      phoneNumbers: [],
      emails: [],
      upiIds: [],
      amounts: [],
      dates: [],
      urls: [],
      claims: [],
    },
    eventTimestamp: null,
    hasEmbedding: true,
    createdAt: '2026-12-09T10:00:00.000Z',
  };
}

describe('AI Investigation Router & Contradiction Detector', () => {
  it('routes self-contained single text item to Route 1 (direct_analysis)', () => {
    const ev = makeEvidence({
      rawContent: 'Someone knocked on my door asking for donations.',
    });
    const plan = buildDeterministicRoutingPlan([ev]);
    expect(plan.decision).toBe('direct_analysis');
    expect(plan.toolsToInvoke).toHaveLength(0);
  });

  it('routes cases with URLs, UPI handles, or claimed brands to Route 2 (tool_augmented)', () => {
    const ev = makeEvidence({
      extractedEntities: {
        names: [],
        claimedBrands: ['Amazon'],
        phoneNumbers: [],
        emails: [],
        upiIds: ['ramesh@okaxis'],
        amounts: ['₹4,999'],
        dates: [],
        urls: ['https://amaz0n-verify-pay.xyz'],
        claims: ['Refund hold'],
      },
    });
    const plan = buildDeterministicRoutingPlan([ev]);
    expect(plan.decision).toBe('tool_augmented');
    expect(plan.toolsToInvoke).toContain('inspect_domain_and_url');
    expect(plan.toolsToInvoke).toContain('analyze_upi_handle');
    expect(plan.toolsToInvoke).toContain('lookup_web_reputation');
  });

  it('detects cross-evidence brand impersonation and amount contradictions', () => {
    const chatEv = makeEvidence({
      id: '00000000-0000-0000-0000-000000000001',
      type: 'chat',
      extractedEntities: {
        names: [],
        claimedBrands: ['Amazon'],
        phoneNumbers: ['+1-855-902-4418', '+91-98201-44109'],
        emails: [],
        upiIds: [],
        amounts: ['₹89,900'],
        dates: ['2026-12-09'],
        urls: ['https://amaz0n-verify-pay.xyz/refund'],
        claims: [],
      },
    });

    const invoiceEv = makeEvidence({
      id: '00000000-0000-0000-0000-000000000002',
      type: 'invoice',
      extractedEntities: {
        names: [],
        claimedBrands: ['Amazon'],
        phoneNumbers: [],
        emails: ['billing@amaz0n-verify-pay.xyz'],
        upiIds: [],
        amounts: ['₹94,500'],
        dates: ['2026-12-11'],
        urls: [],
        claims: [],
      },
    });

    const signals = detectCrossEvidenceContradictions([chatEv, invoiceEv], [
      {
        sourceId: chatEv.id,
        targetId: invoiceEv.id,
        cosineSimilarity: 0.78,
      },
    ]);

    expect(signals.some((s) => s.category === 'brand_impersonation')).toBe(true);
    expect(signals.some((s) => s.title.includes('Conflicting transaction amounts'))).toBe(true);
    expect(signals.some((s) => s.title.includes('country codes'))).toBe(true);
  });
});
