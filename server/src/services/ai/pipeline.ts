import {
  investigationSynthesisSchema,
  type CaseDetailDTO,
  type CaseStatus,
  type EvidenceItemDTO,
  type InvestigationSynthesis,
  type SuspiciousSignalDraft,
  type ToolCallRecord,
  type UrlCheckFindings,
} from '@scamcase/shared';
import { analysisRunRepository } from '../../repositories/analysisRunRepository';
import { caseRepository } from '../../repositories/caseRepository';
import {
  evidenceRepository,
  type SimilarEvidencePair,
} from '../../repositories/evidenceRepository';
import { signalRepository } from '../../repositories/signalRepository';
import { urlCheckRepository } from '../../repositories/urlCheckRepository';
import { NotFoundError, ServiceUnavailableError } from '../../middleware/errorHandler';
import { analyzeUpiInput, type UpiAnalysisResult } from '../tools/upiAnalyzer';
import { lookupWebReputation, runFullUrlCheck } from '../tools/urlSafetyChecker';
import { detectCrossEvidenceContradictions } from './contradictionDetector';
import { llmClient } from './llmClient';
import { SYNTHESIS_SYSTEM_PROMPT } from './prompts';
import { decideInvestigationRoute } from './router';

export async function runCaseInvestigationPipeline(
  caseId: string,
  userId: string
): Promise<CaseDetailDTO> {
  const existingCase = await caseRepository.findByIdAndUser(caseId, userId);
  if (!existingCase) {
    throw new NotFoundError('Investigation case not found.');
  }

  if (!llmClient.isConfigured()) {
    throw new ServiceUnavailableError(
      `AI investigation requires an LLM API key. Configure ${
        process.env.AI_PROVIDER === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'
      } in your environment and retry.`
    );
  }

  const runId = await analysisRunRepository.createRunning(caseId);
  const toolCalls: ToolCallRecord[] = [];
  let routingDecision: 'direct_analysis' | 'tool_augmented' | null = null;

  try {
    await caseRepository.update(caseId, userId, { status: 'investigating' });

    const evidence = await evidenceRepository.listByCaseTimeline(caseId);
    if (evidence.length === 0) {
      throw new Error('Add at least one piece of evidence before running AI investigation.');
    }

    // Backfill embeddings for any evidence item missing one
    for (const item of evidence) {
      if (!item.hasEmbedding) {
        const textToEmbed =
          item.extractedText ||
          item.rawContent ||
          `${item.type} evidence: ${JSON.stringify(item.extractedEntities)}`;
        if (textToEmbed.trim()) {
          const vector = await llmClient.embedText(textToEmbed);
          await evidenceRepository.updateExtractionAndEmbedding(item.id, {
            embedding: vector,
          });
          item.hasEmbedding = true;
        }
      }
    }

    // Step 1: Explicit AI Routing Decision
    const routingPlan = await decideInvestigationRoute(evidence);
    routingDecision = routingPlan.decision;

    // Collect claimed brands across case
    const caseBrands = Array.from(
      new Set(evidence.flatMap((e) => e.extractedEntities.claimedBrands))
    );

    const urlCheckResults: Array<{
      evidenceId: string | null;
      url: string;
      domain: string;
      isSuspicious: boolean;
      findings: UrlCheckFindings;
    }> = [];
    const upiResults: UpiAnalysisResult[] = [];
    const webReputationResults: Array<{ query: string; provider: string; snippets: string[] }> = [];
    let similarPairs: SimilarEvidencePair[] = [];

    // Step 2: Execute tools if Route 2 ("tool_augmented") is selected
    if (routingPlan.decision === 'tool_augmented') {
      // 2a. URL & Domain Verification tool
      if (
        routingPlan.toolsToInvoke.includes('inspect_domain_and_url') ||
        routingPlan.toolsToInvoke.includes('check_brand_impersonation')
      ) {
        const urlToEvidence = new Map<string, string>();
        for (const item of evidence) {
          for (const u of item.extractedEntities.urls) {
            if (!urlToEvidence.has(u)) urlToEvidence.set(u, item.id);
          }
        }
        for (const u of routingPlan.targetUrls) {
          if (!urlToEvidence.has(u) && evidence[0]) {
            urlToEvidence.set(u, evidence[0].id);
          }
        }

        for (const [targetUrl, evidenceId] of urlToEvidence.entries()) {
          const started = Date.now();
          try {
            const check = await runFullUrlCheck(targetUrl, caseBrands);
            urlCheckResults.push({
              evidenceId,
              url: check.findings.normalizedUrl,
              domain: check.domain,
              isSuspicious: check.isSuspicious,
              findings: check.findings,
            });
            toolCalls.push({
              toolName: 'inspect_domain_and_url',
              input: { url: targetUrl, claimedBrands: caseBrands },
              outputSummary: `Domain ${check.domain}: verdict=${check.findings.reputationVerdict}, riskScore=${check.findings.riskScore}, flags=${check.findings.riskFlags.length}`,
              durationMs: Date.now() - started,
              succeeded: true,
            });
          } catch (err) {
            toolCalls.push({
              toolName: 'inspect_domain_and_url',
              input: { url: targetUrl },
              outputSummary: `Inspection failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
              durationMs: Date.now() - started,
              succeeded: false,
            });
          }
        }
      }

      // 2b. UPI Payment Handle Analyzer
      if (routingPlan.toolsToInvoke.includes('analyze_upi_handle')) {
        const started = Date.now();
        const combinedUpiText = [
          ...routingPlan.targetUpiIds,
          ...evidence
            .filter((e) => e.type === 'upi' || e.extractedEntities.upiIds.length > 0)
            .map((e) => e.rawContent || e.extractedText || ''),
        ].join('\n');

        const analyzed = analyzeUpiInput(combinedUpiText, caseBrands);
        upiResults.push(...analyzed);
        toolCalls.push({
          toolName: 'analyze_upi_handle',
          input: { upiCount: analyzed.length, claimedBrands: caseBrands },
          outputSummary: `Analyzed ${analyzed.length} UPI VPA(s); max riskScore=${Math.max(
            0,
            ...analyzed.map((a) => a.riskScore)
          )}`,
          durationMs: Date.now() - started,
          succeeded: true,
        });
      }

      // 2c. Web Reputation / Search tool
      if (routingPlan.toolsToInvoke.includes('lookup_web_reputation')) {
        const queries = Array.from(
          new Set([
            ...urlCheckResults.map((u) => u.domain),
            ...upiResults.map((u) => u.vpa),
            ...routingPlan.targetClaims,
          ])
        ).slice(0, 3);

        for (const query of queries) {
          const started = Date.now();
          const rep = await lookupWebReputation(query);
          webReputationResults.push({ query, ...rep });
          toolCalls.push({
            toolName: 'lookup_web_reputation',
            input: { query },
            outputSummary: `Provider=${rep.provider}, snippets=${rep.snippets.length}`,
            durationMs: Date.now() - started,
            succeeded: true,
          });
        }
      }

      // 2d. pgvector Semantic Cross-Reference tool
      if (routingPlan.toolsToInvoke.includes('cross_reference_evidence_vectors')) {
        const started = Date.now();
        similarPairs = await evidenceRepository.findSimilarEvidencePairs(caseId, 0.2, 20);
        toolCalls.push({
          toolName: 'cross_reference_evidence_vectors',
          input: { caseId, evidenceCount: evidence.length },
          outputSummary: `Found ${similarPairs.length} pgvector semantically linked evidence pair(s).`,
          durationMs: Date.now() - started,
          succeeded: true,
        });
      }
    }

    // Step 3: Deterministic contradiction detector (feeds into LLM synthesis)
    const deterministicContradictions = detectCrossEvidenceContradictions(
      evidence,
      similarPairs
    );

    // Step 4: Final LLM Structured Synthesis
    const synthesisPromptPayload = {
      caseTitle: existingCase.title,
      caseDescription: existingCase.description,
      routingPlan,
      chronologicalEvidence: evidence.map((e: EvidenceItemDTO) => ({
        id: e.id,
        type: e.type,
        eventTimestamp: e.eventTimestamp ?? e.createdAt,
        extractedText: (e.extractedText ?? e.rawContent ?? '').slice(0, 2000),
        extractedEntities: e.extractedEntities,
      })),
      pgvectorSimilarPairs: similarPairs,
      deterministicContradictions,
      urlCheckFindings: urlCheckResults.map((u) => ({
        evidenceId: u.evidenceId,
        url: u.url,
        domain: u.domain,
        isSuspicious: u.isSuspicious,
        findings: u.findings,
      })),
      upiAnalysis: upiResults,
      webReputation: webReputationResults,
    };

    const synthesis: InvestigationSynthesis = await llmClient.generateStructuredJson(
      SYNTHESIS_SYSTEM_PROMPT,
      `Investigate the following case and tool evidence:\n${JSON.stringify(
        synthesisPromptPayload,
        null,
        2
      )}`,
      investigationSynthesisSchema
    );

    const validEvidenceIds = new Set(evidence.map((e) => e.id));
    const sanitizedSignals: SuspiciousSignalDraft[] = synthesis.signals.map((s) => ({
      ...s,
      linkedEvidenceIds: (s.linkedEvidenceIds ?? []).filter((id) => validEvidenceIds.has(id)),
    }));

    // Ensure high-confidence deterministic contradictions aren't dropped by LLM
    for (const det of deterministicContradictions) {
      const alreadyCovered = sanitizedSignals.some(
        (s) =>
          s.category === det.category &&
          s.title.toLowerCase().includes(det.title.slice(0, 18).toLowerCase())
      );
      if (!alreadyCovered) {
        sanitizedSignals.push(det);
      }
    }

    const finalStatus: CaseStatus =
      synthesis.verdict === 'likely_scam' || synthesis.riskScore >= 70
        ? 'high_risk'
        : synthesis.recommendedStatus;

    // Step 5: Persist URL checks, signals, case verdict/summary/next_steps, and analysis run
    await urlCheckRepository.replaceForCase(caseId, urlCheckResults);
    await signalRepository.replaceForCase(caseId, sanitizedSignals);
    await caseRepository.updateAnalysisResult(caseId, {
      status: finalStatus,
      riskScore: synthesis.riskScore,
      verdict: synthesis.verdict,
      summary: synthesis.summary,
      nextSteps: synthesis.nextSteps,
    });
    await analysisRunRepository.completeRun(runId, routingPlan.decision, toolCalls);

    const updatedCase = await caseRepository.findByIdAndUser(caseId, userId);
    const [signals, checks, runs] = await Promise.all([
      signalRepository.listByCase(caseId),
      urlCheckRepository.listByCase(caseId),
      analysisRunRepository.listByCase(caseId),
    ]);

    return {
      id: updatedCase!.id,
      userId: updatedCase!.userId,
      title: updatedCase!.title,
      description: updatedCase!.description,
      status: updatedCase!.status as CaseStatus,
      isArchived: updatedCase!.isArchived,
      riskScore: updatedCase!.riskScore,
      verdict: updatedCase!.verdict as CaseDetailDTO['verdict'],
      summary: updatedCase!.summary,
      nextSteps: updatedCase!.nextStepsJson,
      createdAt: updatedCase!.createdAt.toISOString(),
      updatedAt: updatedCase!.updatedAt.toISOString(),
      evidenceItems: evidence,
      suspiciousSignals: signals,
      urlChecks: checks,
      analysisRuns: runs,
    };
  } catch (err) {
    await analysisRunRepository.failRun(
      runId,
      err instanceof Error ? err.message : 'Investigation failed',
      routingDecision,
      toolCalls
    );
    throw err;
  }
}
