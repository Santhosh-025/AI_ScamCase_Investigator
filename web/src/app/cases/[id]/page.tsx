'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  CASE_STATUSES,
  type CaseDetailDTO,
  type CaseStatus,
  type EvidenceType,
} from '@scamcase/shared';
import {
  ArrowLeft,
  Clock,
  FileSearch,
  Inbox,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { EvidenceIntakePanel } from '@/components/EvidenceIntakePanel';
import { EvidenceTimelinePanel } from '@/components/EvidenceTimelinePanel';
import { InvestigationReportPanel } from '@/components/InvestigationReportPanel';
import { Navbar } from '@/components/Navbar';
import { StatusBadge } from '@/components/StatusBadge';
import { Toast, type ToastMessage } from '@/components/Toast';
import { apiClient } from '@/lib/api';
import { useAuth } from '@/lib/authContext';

type WorkspaceTab = 'intake' | 'timeline' | 'report';

export default function CaseWorkspacePage() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [detail, setDetail] = useState<CaseDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('report');
  const [investigating, setInvestigating] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ id: String(Date.now()), type, text });
  }, []);

  const fetchCase = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getCase(caseId);
      setDetail(res.case);
      if (res.case.evidenceItems.length === 0) {
        setActiveTab('intake');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load case.');
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
      return;
    }
    if (user) {
      void fetchCase();
    }
  }, [authLoading, user, router, fetchCase]);

  const handleStatusChange = async (newStatus: CaseStatus) => {
    if (!detail) return;
    try {
      await apiClient.updateCase(detail.id, { status: newStatus });
      setDetail((prev) => (prev ? { ...prev, status: newStatus } : prev));
      notify('success', `Case status updated to "${newStatus.replace('_', ' ')}".`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleDeleteCase = async () => {
    if (!detail) return;
    try {
      await apiClient.deleteCase(detail.id);
      router.push('/');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleAddTextEvidence = async (input: {
    type: EvidenceType;
    rawContent: string;
    eventTimestamp?: string | null;
  }) => {
    if (!detail) return;
    await apiClient.addTextEvidence(detail.id, input);
    notify('success', 'Evidence added and entities extracted.');
    await fetchCase();
  };

  const handleUploadFile = async (input: {
    file: File;
    type?: EvidenceType;
    captionText?: string;
    eventTimestamp?: string | null;
  }) => {
    if (!detail) return;
    await apiClient.uploadEvidenceFile(detail.id, input);
    notify('success', 'File uploaded and processed.');
    await fetchCase();
  };

  const handleDeleteEvidence = async (evidenceId: string) => {
    if (!detail) return;
    await apiClient.deleteEvidence(detail.id, evidenceId);
    notify('success', 'Evidence removed.');
    await fetchCase();
  };

  const handleRunInvestigation = async () => {
    if (!detail) return;
    setInvestigating(true);
    try {
      const res = await apiClient.runInvestigation(detail.id);
      setDetail(res.case);
      setActiveTab('report');
      notify('success', 'AI Investigation & Domain Forensics completed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Investigation failed.');
    } finally {
      setInvestigating(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-slate-950">
        <Navbar />
        <div className="flex h-[70vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="min-h-screen bg-slate-950">
        <Navbar />
        <div className="mx-auto max-w-2xl px-4 py-16 text-center">
          <p className="text-base font-semibold text-rose-300">
            {error || 'Investigation case not found.'}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Cases</span>
          </Link>
        </div>
      </div>
    );
  }

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'intake',
      label: '1. Evidence Intake & List',
      count: detail.evidenceItems.length,
      icon: Inbox,
    },
    {
      id: 'timeline',
      label: '2. Evidence Timeline',
      count: detail.evidenceItems.length,
      icon: Clock,
    },
    {
      id: 'report',
      label: '3. AI Investigation Report',
      count: detail.suspiciousSignals.length,
      icon: FileSearch,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Top Breadcrumb & Case Header */}
        <div className="mb-6 rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All Cases</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.status} />
              <select
                value={detail.status}
                onChange={(e) => void handleStatusChange(e.target.value as CaseStatus)}
                aria-label="Case status"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {CASE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    Status: {s.replace('_', ' ')}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={investigating || detail.evidenceItems.length === 0}
                onClick={() => void handleRunInvestigation()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {investigating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Run Investigation</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDeleteCase()}
                className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                title="Delete case"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <h1 className="mt-3 text-xl font-bold text-white sm:text-2xl">{detail.title}</h1>
          {detail.description && (
            <p className="mt-1.5 text-sm text-slate-400">{detail.description}</p>
          )}
        </div>

        {/* 3-Panel Workspace Tab Bar */}
        <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Panel */}
        {activeTab === 'intake' && (
          <EvidenceIntakePanel
            evidenceItems={detail.evidenceItems}
            onAddTextEvidence={handleAddTextEvidence}
            onUploadFile={handleUploadFile}
            onDeleteEvidence={handleDeleteEvidence}
          />
        )}

        {activeTab === 'timeline' && (
          <EvidenceTimelinePanel
            caseId={detail.id}
            evidenceItems={detail.evidenceItems}
            signals={detail.suspiciousSignals}
          />
        )}

        {activeTab === 'report' && (
          <InvestigationReportPanel
            caseDetail={detail}
            investigating={investigating}
            onRunInvestigation={handleRunInvestigation}
            onNotify={notify}
          />
        )}
      </main>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
