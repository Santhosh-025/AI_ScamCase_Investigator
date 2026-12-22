import { describe, expect, it } from 'vitest';
import {
  extractedEntitiesSchema,
  investigationSynthesisSchema,
} from '@scamcase/shared';
import {
  extractDeterministicEntities,
  mergeExtractedEntities,
} from '../services/documentExtractor';
import { verifyFileMagicBytes } from '../middleware/upload';

describe('Entity Extraction & Schema Validation', () => {
  it('extracts URLs, phone numbers, amounts, brands, and UPI IDs from scam WhatsApp text', () => {
    const sample =
      'URGENT from Amazon Priority Support (+1-855-902-4418): Your order of ₹89,900 on 2026-12-09 is pending. ' +
      'Verify at https://amaz0n-verify-pay.xyz/refund-hold or pay ₹4,999 via upi://pay?pa=ramesh.kumar8421@okaxis&pn=AmazonRefundDesk&am=4999';

    const entities = extractDeterministicEntities(sample);

    expect(entities.claimedBrands).toContain('Amazon');
    expect(entities.urls).toContain('https://amaz0n-verify-pay.xyz/refund-hold');
    expect(entities.upiIds).toContain('ramesh.kumar8421@okaxis');
    expect(entities.names).toContain('AmazonRefundDesk');
    expect(entities.amounts.some((a) => a.includes('89,900'))).toBe(true);
    expect(entities.phoneNumbers.length).toBeGreaterThanOrEqual(1);
    expect(entities.dates).toContain('2026-12-09');
    expect(entities.eventTimestamp).toBe('2026-12-09T00:00:00.000Z');
  });

  it('merges primary LLM entities with deterministic fallback entities without duplicates', () => {
    const llm = extractedEntitiesSchema.parse({
      names: ['Ramesh Kumar'],
      claimedBrands: ['Amazon'],
      urls: ['https://amaz0n-verify-pay.xyz/refund-hold'],
      claims: ['Claims unauthorized iPhone order'],
    });
    const det = extractDeterministicEntities(
      'Contact billing-desk@amaz0n-verify-pay.xyz and https://amaz0n-verify-pay.xyz/refund-hold'
    );

    const merged = mergeExtractedEntities(llm, det);
    expect(merged.urls).toEqual(['https://amaz0n-verify-pay.xyz/refund-hold']);
    expect(merged.emails).toEqual(['billing-desk@amaz0n-verify-pay.xyz']);
    expect(merged.claims).toEqual(['Claims unauthorized iPhone order']);
  });

  it('validates investigation synthesis JSON strictly with Zod', () => {
    const valid = investigationSynthesisSchema.parse({
      riskScore: 92,
      verdict: 'likely_scam',
      recommendedStatus: 'high_risk',
      summary: 'Strong brand impersonation and lookalike phishing domain confirmed.',
      signals: [
        {
          severity: 'critical',
          category: 'brand_impersonation',
          title: 'Fake Amazon domain',
          explanation: 'Uses amaz0n-verify-pay.xyz instead of official amazon.in.',
          linkedEvidenceIds: ['00000000-0000-0000-0000-000000000001'],
        },
      ],
      nextSteps: [
        {
          id: 'step-1',
          priority: 'immediate',
          action: 'Do not send UPI payment',
          rationale: 'Legitimate refunds never charge verification fees.',
        },
      ],
    });

    expect(valid.riskScore).toBe(92);
    expect(() =>
      investigationSynthesisSchema.parse({
        riskScore: 150,
        verdict: 'likely_scam',
        recommendedStatus: 'high_risk',
        summary: 'Too short',
        signals: [],
        nextSteps: [],
      })
    ).toThrow();
  });

  it('verifies file magic bytes accurately against MIME type', () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pdfBytes = Buffer.from('%PDF-1.7\n...');
    const spoofedPng = Buffer.from('not really a png');

    expect(verifyFileMagicBytes(pngBytes, 'image/png')).toBe(true);
    expect(verifyFileMagicBytes(pdfBytes, 'application/pdf')).toBe(true);
    expect(verifyFileMagicBytes(spoofedPng, 'image/png')).toBe(false);
    expect(verifyFileMagicBytes(Buffer.from('plain text log'), 'text/plain')).toBe(true);
  });
});
