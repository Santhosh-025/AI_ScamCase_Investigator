import {
  KNOWN_BRANDS,
  type EvidenceItemDTO,
  type SuspiciousSignalDraft,
} from '@scamcase/shared';
import type { SimilarEvidencePair } from '../../repositories/evidenceRepository';

function parseNumericAmount(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function getEmailDomain(email: string): string {
  return (email.split('@')[1] ?? '').toLowerCase();
}

function getUrlDomain(rawUrl: string): string {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    return new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return rawUrl.toLowerCase();
  }
}

/**
 * Cross-compares extracted entities across all case evidence items (and pgvector
 * similarity pairs) to surface concrete contradictions before final AI synthesis.
 */
export function detectCrossEvidenceContradictions(
  evidence: EvidenceItemDTO[],
  similarPairs: SimilarEvidencePair[] = []
): SuspiciousSignalDraft[] {
  const signals: SuspiciousSignalDraft[] = [];

  // 1. Brand vs Domain / Email mismatch across evidence
  const allClaimedBrands = new Set<string>();
  const brandEvidenceIds = new Set<string>();
  for (const item of evidence) {
    for (const brand of item.extractedEntities.claimedBrands) {
      allClaimedBrands.add(brand);
      brandEvidenceIds.add(item.id);
    }
  }

  for (const brand of allClaimedBrands) {
    const brandDef = KNOWN_BRANDS.find(
      (b) => b.brand.toLowerCase() === brand.toLowerCase()
    );
    if (!brandDef) continue;

    const mismatchedEvidenceIds = new Set<string>(brandEvidenceIds);
    const mismatchedDomains = new Set<string>();

    for (const item of evidence) {
      for (const email of item.extractedEntities.emails) {
        const domain = getEmailDomain(email);
        const isOfficial = brandDef.officialDomains.some(
          (od) => domain === od || domain.endsWith(`.${od}`)
        );
        if (!isOfficial) {
          mismatchedDomains.add(email);
          mismatchedEvidenceIds.add(item.id);
        }
      }
      for (const u of item.extractedEntities.urls) {
        const domain = getUrlDomain(u);
        const isOfficial = brandDef.officialDomains.some(
          (od) => domain === od || domain.endsWith(`.${od}`)
        );
        if (!isOfficial) {
          mismatchedDomains.add(domain);
          mismatchedEvidenceIds.add(item.id);
        }
      }
    }

    if (mismatchedDomains.size > 0) {
      signals.push({
        severity: 'critical',
        category: 'brand_impersonation',
        title: `Claimed "${brandDef.brand}" identity contradicts sender domains`,
        explanation: `Evidence claims to represent ${brandDef.brand}, but uses unaffiliated domain(s)/email(s): ${Array.from(
          mismatchedDomains
        ).join(', ')}. Official ${brandDef.brand} communication only uses ${brandDef.officialDomains.join(', ')}.`,
        linkedEvidenceIds: Array.from(mismatchedEvidenceIds),
      });
    }
  }

  // 2. Monetary amount contradictions between chat/email vs invoice (excluding small verification fees flagged separately)
  const amountMentions: Array<{ evidenceId: string; type: string; raw: string; value: number }> = [];
  for (const item of evidence) {
    for (const amt of item.extractedEntities.amounts) {
      const value = parseNumericAmount(amt);
      if (value !== null && value > 0) {
        amountMentions.push({ evidenceId: item.id, type: item.type, raw: amt, value });
      }
    }
  }

  const orderAmounts = amountMentions.filter((m) => m.type !== 'upi');
  if (orderAmounts.length >= 2) {
    const distinctValues = new Set(orderAmounts.map((a) => a.value));
    if (distinctValues.size > 1) {
      const evidenceIds = Array.from(new Set(orderAmounts.map((a) => a.evidenceId)));
      if (evidenceIds.length >= 2) {
        signals.push({
          severity: 'high',
          category: 'cross_evidence_contradiction',
          title: 'Conflicting transaction amounts across messages and documents',
          explanation: `Different evidence items quote inconsistent amounts (${orderAmounts
            .map((a) => `${a.raw} in ${a.type}`)
            .join(' vs ')}). Legitimate automated invoices match the exact alert total.`,
          linkedEvidenceIds: evidenceIds,
        });
      }
    }
  }

  // 3. Multiple distinct phone country codes or conflicting support contacts
  const phoneEntries: Array<{ evidenceId: string; phone: string; code: string }> = [];
  for (const item of evidence) {
    for (const p of item.extractedEntities.phoneNumbers) {
      const match = p.trim().match(/^(\+\d{1,3})/);
      phoneEntries.push({
        evidenceId: item.id,
        phone: p,
        code: match?.[1] ?? 'local',
      });
    }
  }
  const countryCodes = new Set(phoneEntries.map((p) => p.code).filter((c) => c !== 'local'));
  if (countryCodes.size > 1) {
    signals.push({
      severity: 'high',
      category: 'cross_evidence_contradiction',
      title: 'Conflicting international phone country codes across support contacts',
      explanation: `The case references phone numbers from multiple countries (${phoneEntries
        .map((p) => p.phone)
        .join(', ')}), which is atypical for local customer support and common in scam operations.`,
      linkedEvidenceIds: Array.from(new Set(phoneEntries.map((p) => p.evidenceId))),
    });
  }

  // 4. Semantic cluster confirmation from pgvector similarity
  if (similarPairs.length > 0 && evidence.length >= 2) {
    const strongPairs = similarPairs.filter((p) => p.cosineSimilarity >= 0.45);
    if (strongPairs.length > 0 && signals.length === 0) {
      const top = strongPairs[0]!;
      signals.push({
        severity: 'medium',
        category: 'cross_evidence_contradiction',
        title: 'Closely linked narrative across separate evidence items',
        explanation: `Vector similarity analysis (${Math.round(
          top.cosineSimilarity * 100
        )}% semantic match) links multiple items in the same social-engineering flow for combined review.`,
        linkedEvidenceIds: [top.sourceId, top.targetId],
      });
    }
  }

  return signals;
}
