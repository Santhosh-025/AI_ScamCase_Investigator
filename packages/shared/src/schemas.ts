import { z } from 'zod';
import {
  ANALYSIS_RUN_STATUSES,
  CASE_STATUSES,
  CASE_VERDICTS,
  EVIDENCE_TYPES,
  ROUTING_DECISIONS,
  SIGNAL_SEVERITIES,
} from './constants';

export const extractedEntitiesSchema = z.object({
  names: z.array(z.string()).default([]),
  claimedBrands: z.array(z.string()).default([]),
  phoneNumbers: z.array(z.string()).default([]),
  emails: z.array(z.string()).default([]),
  upiIds: z.array(z.string()).default([]),
  amounts: z.array(z.string()).default([]),
  dates: z.array(z.string()).default([]),
  urls: z.array(z.string()).default([]),
  claims: z.array(z.string()).default([]),
  eventTimestamp: z.string().nullable().optional(),
  summary: z.string().optional(),
});

export type ExtractedEntities = z.infer<typeof extractedEntitiesSchema>;

export const suspiciousSignalDraftSchema = z.object({
  severity: z.enum(SIGNAL_SEVERITIES),
  category: z.string().min(1).max(80),
  title: z.string().min(3).max(200),
  explanation: z.string().min(10),
  linkedEvidenceIds: z.array(z.string()).default([]),
});

export type SuspiciousSignalDraft = z.infer<typeof suspiciousSignalDraftSchema>;

export const nextStepSchema = z.object({
  id: z.string().optional(),
  priority: z.enum(['immediate', 'high', 'standard']),
  action: z.string().min(3),
  rationale: z.string().min(5),
});

export type NextStepItem = z.infer<typeof nextStepSchema>;

export const investigationSynthesisSchema = z.object({
  riskScore: z.number().int().min(0).max(100),
  verdict: z.enum(['safe', 'suspicious', 'likely_scam']),
  recommendedStatus: z.enum(CASE_STATUSES),
  summary: z.string().min(20),
  signals: z.array(suspiciousSignalDraftSchema),
  nextSteps: z.array(nextStepSchema).min(1),
});

export type InvestigationSynthesis = z.infer<typeof investigationSynthesisSchema>;

export const routingDecisionSchema = z.object({
  decision: z.enum(ROUTING_DECISIONS),
  reason: z.string().min(5),
  toolsToInvoke: z.array(
    z.enum([
      'inspect_domain_and_url',
      'check_brand_impersonation',
      'lookup_web_reputation',
      'analyze_upi_handle',
      'cross_reference_evidence_vectors',
    ])
  ),
  targetUrls: z.array(z.string()).default([]),
  targetUpiIds: z.array(z.string()).default([]),
  targetClaims: z.array(z.string()).default([]),
});

export type RoutingPlan = z.infer<typeof routingDecisionSchema>;

export const urlFindingsSchema = z.object({
  normalizedUrl: z.string(),
  domain: z.string(),
  isIpAddress: z.boolean(),
  usesHttps: z.boolean(),
  dnsResolved: z.boolean(),
  ipAddresses: z.array(z.string()),
  mxRecords: z.array(z.string()),
  tlsValid: z.boolean().nullable(),
  tlsIssuer: z.string().nullable(),
  tlsExpiresAt: z.string().nullable(),
  domainAgeDays: z.number().nullable(),
  registrar: z.string().nullable(),
  registrationDate: z.string().nullable(),
  redirectChain: z.array(z.string()),
  httpStatus: z.number().nullable(),
  lookalikeBrand: z.string().nullable(),
  lookalikeReason: z.string().nullable(),
  suspiciousTld: z.boolean(),
  reputationVerdict: z.enum(['clean', 'suspicious', 'malicious', 'unknown']),
  riskFlags: z.array(z.string()),
  riskScore: z.number().int().min(0).max(100),
});

export type UrlCheckFindings = z.infer<typeof urlFindingsSchema>;

export const toolCallRecordSchema = z.object({
  toolName: z.string(),
  input: z.record(z.unknown()),
  outputSummary: z.string(),
  durationMs: z.number(),
  succeeded: z.boolean(),
});

export type ToolCallRecord = z.infer<typeof toolCallRecordSchema>;

// --- Auth DTOs ---
export const registerSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8).max(128),
  name: z.string().min(2).max(100).trim(),
});

export const loginSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

// --- Case DTOs ---
export const createCaseSchema = z.object({
  title: z.string().min(3).max(200).trim(),
  description: z.string().max(4000).trim().optional().default(''),
});

export const updateCaseSchema = z.object({
  title: z.string().min(3).max(200).trim().optional(),
  description: z.string().max(4000).trim().optional(),
  status: z.enum(CASE_STATUSES).optional(),
  isArchived: z.boolean().optional(),
});

// --- Evidence DTOs ---
export const createTextEvidenceSchema = z.object({
  type: z.enum(EVIDENCE_TYPES),
  rawContent: z.string().min(1).max(50000).trim(),
  eventTimestamp: z.string().datetime({ offset: true }).optional().nullable(),
});

// --- Response Interfaces ---
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface CaseSummaryDTO {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: (typeof CASE_STATUSES)[number];
  isArchived: boolean;
  riskScore: number | null;
  verdict: (typeof CASE_VERDICTS)[number];
  summary: string | null;
  nextSteps: NextStepItem[];
  evidenceCount?: number;
  signalCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceItemDTO {
  id: string;
  caseId: string;
  type: (typeof EVIDENCE_TYPES)[number];
  rawContent: string | null;
  fileUrl: string | null;
  extractedText: string | null;
  extractedEntities: ExtractedEntities;
  eventTimestamp: string | null;
  hasEmbedding: boolean;
  createdAt: string;
}

export interface SuspiciousSignalDTO {
  id: string;
  caseId: string;
  severity: (typeof SIGNAL_SEVERITIES)[number];
  category: string;
  title: string;
  explanation: string;
  evidenceIds: string[];
  createdAt: string;
}

export interface UrlCheckDTO {
  id: string;
  caseId: string;
  evidenceId: string | null;
  url: string;
  domain: string;
  isSuspicious: boolean;
  findings: UrlCheckFindings;
  checkedAt: string;
}

export interface AnalysisRunDTO {
  id: string;
  caseId: string;
  status: (typeof ANALYSIS_RUN_STATUSES)[number];
  routingDecision: (typeof ROUTING_DECISIONS)[number] | null;
  toolCalls: ToolCallRecord[];
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface CaseDetailDTO extends CaseSummaryDTO {
  evidenceItems: EvidenceItemDTO[];
  suspiciousSignals: SuspiciousSignalDTO[];
  urlChecks: UrlCheckDTO[];
  analysisRuns: AnalysisRunDTO[];
}
