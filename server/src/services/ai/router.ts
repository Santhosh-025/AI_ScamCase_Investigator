import {
  routingDecisionSchema,
  type EvidenceItemDTO,
  type RoutingPlan,
} from '@scamcase/shared';
import { llmClient } from './llmClient';
import { ROUTING_SYSTEM_PROMPT } from './prompts';

/**
 * Deterministic pre-router baseline used to guarantee external tools are never skipped
 * when URLs, UPI handles, or claimed brands exist in evidence.
 */
export function buildDeterministicRoutingPlan(evidence: EvidenceItemDTO[]): RoutingPlan {
  const urls = new Set<string>();
  const upiIds = new Set<string>();
  const claims = new Set<string>();
  const brands = new Set<string>();

  for (const item of evidence) {
    for (const u of item.extractedEntities.urls) urls.add(u);
    for (const upi of item.extractedEntities.upiIds) upiIds.add(upi);
    for (const b of item.extractedEntities.claimedBrands) brands.add(b);
    for (const c of item.extractedEntities.claims) claims.add(c);
  }

  const toolsToInvoke = new Set<RoutingPlan['toolsToInvoke'][number]>();
  if (urls.size > 0) {
    toolsToInvoke.add('inspect_domain_and_url');
    toolsToInvoke.add('check_brand_impersonation');
  }
  if (upiIds.size > 0) {
    toolsToInvoke.add('analyze_upi_handle');
  }
  if (brands.size > 0 || urls.size > 0) {
    toolsToInvoke.add('lookup_web_reputation');
  }
  if (evidence.length > 1) {
    toolsToInvoke.add('cross_reference_evidence_vectors');
  }

  const needsTools = toolsToInvoke.size > 0;

  return routingDecisionSchema.parse({
    decision: needsTools ? 'tool_augmented' : 'direct_analysis',
    reason: needsTools
      ? `Detected ${urls.size} URL(s), ${upiIds.size} UPI handle(s), ${brands.size} claimed brand(s), and ${evidence.length} evidence item(s) requiring external tool verification.`
      : 'Single self-contained text evidence item without URLs, UPI handles, or brand claims.',
    toolsToInvoke: Array.from(toolsToInvoke),
    targetUrls: Array.from(urls),
    targetUpiIds: Array.from(upiIds),
    targetClaims: Array.from(new Set([...brands, ...claims])).slice(0, 6),
  });
}

/**
 * Explicit AI routing step: asks the LLM router to plan tool execution,
 * merged with deterministic safety guarantees so URL/UPI tools are always invoked when present.
 */
export async function decideInvestigationRoute(
  evidence: EvidenceItemDTO[]
): Promise<RoutingPlan> {
  const baseline = buildDeterministicRoutingPlan(evidence);

  if (!llmClient.isConfigured()) {
    return baseline;
  }

  const digest = evidence.map((e) => ({
    id: e.id,
    type: e.type,
    extractedText: (e.extractedText ?? e.rawContent ?? '').slice(0, 500),
    entities: e.extractedEntities,
  }));

  const llmPlan = await llmClient.generateStructuredJson(
    ROUTING_SYSTEM_PROMPT,
    `Case evidence items:\n${JSON.stringify(digest, null, 2)}`,
    routingDecisionSchema
  );

  // Merge LLM routing plan with baseline guardrails
  const mergedTools = Array.from(
    new Set([...llmPlan.toolsToInvoke, ...baseline.toolsToInvoke])
  );
  const decision =
    mergedTools.length > 0 || llmPlan.decision === 'tool_augmented'
      ? 'tool_augmented'
      : 'direct_analysis';

  return routingDecisionSchema.parse({
    decision,
    reason: llmPlan.reason || baseline.reason,
    toolsToInvoke: mergedTools,
    targetUrls: Array.from(new Set([...(llmPlan.targetUrls ?? []), ...baseline.targetUrls])),
    targetUpiIds: Array.from(new Set([...(llmPlan.targetUpiIds ?? []), ...baseline.targetUpiIds])),
    targetClaims: Array.from(new Set([...(llmPlan.targetClaims ?? []), ...baseline.targetClaims])),
  });
}
