'use client';

import React, { useState } from 'react';
import type { CaseDetailDTO, UrlCheckFindings } from '@scamcase/shared';
import {
  CheckSquare,
  Cpu,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import { apiClient } from '@/lib/api';
import { SeverityBadge } from './SeverityBadge';
import { VerdictBanner } from './VerdictBanner';

export function InvestigationReportPanel({
  caseDetail,
  investigating,
  onRunInvestigation,
  onNotify,
}: {
  caseDetail: CaseDetailDTO;
  investigating: boolean;
  onRunInvestigation: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}) {
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState<'pdf' | 'json' | 'markdown' | null>(null);
  const [quickUrl, setQuickUrl] = useState('');
  const [checkingUrl, setCheckingUrl] = useState(false);
  const [quickUrlResult, setQuickUrlResult] = useState<{
    domain: string;
    isSuspicious: boolean;
    findings: UrlCheckFindings;
  } | null>(null);

  const toggleStep = (key: string) => {
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = async (format: 'pdf' | 'json' | 'markdown') => {
    setExporting(format);
    try {
      const { blob, filename } = await apiClient.downloadExport(caseDetail.id, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', `Exported ${format.toUpperCase()} report (${filename}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  };

  const handleQuickUrlCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUrl.trim()) return;
    setCheckingUrl(true);
    try {
      const claimedBrands = Array.from(
        new Set(caseDetail.evidenceItems.flatMap((i) => i.extractedEntities.claimedBrands))
      );
      const res = await apiClient.checkUrl(caseDetail.id, quickUrl.trim(), claimedBrands);
      setQuickUrlResult(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'URL check failed.');
    } finally {
      setCheckingUrl(false);
    }
  };

  const latestRun = caseDetail.analysisRuns[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Top Action & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={investigating || caseDetail.evidenceItems.length === 0}
            onClick={() => void onRunInvestigation()}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {investigating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {investigating
                ? 'Running AI & Domain Forensics...'
                : caseDetail.verdict === 'pending'
                  ? 'Run AI Investigation'
                  : 'Re-run AI Investigation'}
            </span>
          </button>
          {caseDetail.evidenceItems.length === 0 && (
            <span className="text-xs text-slate-400">
              Add evidence first to run investigation.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['pdf', 'json', 'markdown'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport(fmt)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50"
            >
              {exporting === fmt ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export {fmt === 'markdown' ? 'MD' : fmt.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Risk Verdict Banner */}
      <VerdictBanner verdict={caseDetail.verdict} riskScore={caseDetail.riskScore} />

      {/* Executive Summary */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          AI Executive Summary
        </h3>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
          {caseDetail.summary ??
            'No AI summary generated yet. Click "Run AI Investigation" above to analyze all evidence, cross-check contradictions, and verify URLs/UPI handles.'}
        </p>
      </div>

      {/* Suspicious Signals & Contradictions */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Contradictions &amp; Suspicious Signals ({caseDetail.suspiciousSignals.length})
          </h3>
        </div>

        {caseDetail.suspiciousSignals.length === 0 ? (
          <p className="text-sm text-slate-400">
            No suspicious signals recorded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {caseDetail.suspiciousSignals.map((sig) => (
              <div
                key={sig.id}
                className="rounded-xl border border-slate-800 bg-slate-950/75 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={sig.severity} />
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                      {sig.category.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {sig.evidenceIds.length > 0 && (
                    <span className="text-[11px] text-slate-400">
                      Linked to {sig.evidenceIds.length} evidence item
                      {sig.evidenceIds.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <h4 className="mt-2 text-sm font-semibold text-white">{sig.title}</h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  <span className="font-medium text-sky-300">Why this matters: </span>
                  {sig.explanation}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* URL & Domain Verification Checks */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            URL &amp; Domain Verification ({caseDetail.urlChecks.length})
          </h3>

          <form onSubmit={handleQuickUrlCheck} className="flex gap-2">
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="Inspect another URL..."
              className="w-56 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={checkingUrl}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {checkingUrl ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Globe className="h-3.5 w-3.5" />
              )}
              <span>Inspect</span>
            </button>
          </form>
        </div>

        {quickUrlResult && (
          <div className="mb-4 rounded-xl border border-sky-500/40 bg-sky-950/20 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-300">
                Ad-hoc Inspection: {quickUrlResult.domain}
              </span>
              <span className="text-xs font-bold text-white">
                Risk Score: {quickUrlResult.findings.riskScore}/100
              </span>
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-300">
              {quickUrlResult.findings.riskFlags.length > 0 ? (
                quickUrlResult.findings.riskFlags.map((flag, i) => <li key={i}>{flag}</li>)
              ) : (
                <li>No lookalike or technical anomalies detected.</li>
              )}
            </ul>
          </div>
        )}

        {caseDetail.urlChecks.length === 0 ? (
          <p className="text-sm text-slate-400">No URLs inspected in this case yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {caseDetail.urlChecks.map((chk) => (
              <div
                key={chk.id}
                className={`rounded-xl border p-4 ${
                  chk.isSuspicious
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : 'border-emerald-500/30 bg-emerald-950/15'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {chk.isSuspicious ? (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    <span className="font-mono text-sm font-semibold text-white">
                      {chk.domain}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                      chk.isSuspicious
                        ? 'bg-rose-500/20 text-rose-200'
                        : 'bg-emerald-500/20 text-emerald-200'
                    }`}
                  >
                    {chk.findings.reputationVerdict} ({chk.findings.riskScore}/100)
                  </span>
                </div>

                <p className="mt-1.5 flex items-center gap-1 break-all text-xs text-slate-400">
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  {chk.url}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                  <div className="rounded bg-slate-950/60 px-2.5 py-1.5">
                    <span className="text-slate-500">Domain Age: </span>
                    {chk.findings.domainAgeDays !== null
                      ? `${chk.findings.domainAgeDays} days`
                      : 'Unknown'}
                  </div>
                  <div className="rounded bg-slate-950/60 px-2.5 py-1.5">
                    <span className="text-slate-500">TLS Valid: </span>
                    {chk.findings.tlsValid === null
                      ? 'N/A'
                      : chk.findings.tlsValid
                        ? 'Yes'
                        : 'Failed'}
                  </div>
                </div>

                {chk.findings.lookalikeReason && (
                  <p className="mt-2.5 text-xs text-rose-200">
                    {chk.findings.lookalikeReason}
                  </p>
                )}

                {chk.findings.riskFlags.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-300">
                    {chk.findings.riskFlags.map((flag, idx) => (
                      <li key={idx}>{flag}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recommended Next Verification Steps */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          Actionable Next Verification Steps
        </h3>
        {caseDetail.nextSteps.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">
            Run AI investigation to generate tailored verification steps.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {caseDetail.nextSteps.map((step, idx) => {
              const key = step.id || `step-${idx}`;
              const checked = Boolean(checkedSteps[key]);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleStep(key)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    checked
                      ? 'border-emerald-500/30 bg-emerald-950/20 opacity-75'
                      : 'border-slate-800 bg-slate-950/75 hover:border-slate-700'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <Square className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                  )}
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          step.priority === 'immediate'
                            ? 'bg-rose-500/20 text-rose-200'
                            : step.priority === 'high'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {step.priority}
                      </span>
                      <span
                        className={`text-sm font-medium ${
                          checked ? 'text-slate-400 line-through' : 'text-white'
                        }`}
                      >
                        {step.action}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{step.rationale}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* AI Routing & Tool Calling Execution Trace */}
      {latestRun && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                AI Routing &amp; Tool Execution Trace
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-sky-300">
                Route: {latestRun.routingDecision ?? 'pending'}
              </span>
              <span className="text-slate-400">
                {new Date(latestRun.createdAt).toLocaleString()}
              </span>
            </div>
          </div>

          {latestRun.toolCalls.length > 0 && (
            <div className="mt-3 space-y-2">
              {latestRun.toolCalls.map((tc, i) => (
                <div
                  key={`${tc.toolName}-${i}`}
                  className="flex flex-col justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="font-mono font-semibold text-sky-300">
                      {tc.toolName}
                    </span>
                    <span className="ml-2 text-slate-300">{tc.outputSummary}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-500">
                    {tc.durationMs}ms
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
