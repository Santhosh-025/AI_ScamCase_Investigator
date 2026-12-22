'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { CaseStatus, CaseSummaryDTO } from '@scamcase/shared';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  FileWarning,
  FolderOpen,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { CreateCaseModal } from '@/components/CreateCaseModal';
import { Navbar } from '@/components/Navbar';
import { StatusBadge } from '@/components/StatusBadge';
import { Toast, type ToastMessage } from '@/components/Toast';
import { apiClient } from '@/lib/api';
import { useAuth } from '@/lib/authContext';

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [cases, setCases] = useState<CaseSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [statusFilter, setStatusFilter] = useState<CaseStatus | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ id: String(Date.now()), type, text });
  }, []);

  const loadCases = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listCases(includeArchived);
      setCases(res.cases);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load cases.');
    } finally {
      setLoading(false);
    }
  }, [includeArchived, notify]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
      return;
    }
    if (user) {
      void loadCases();
    }
  }, [authLoading, user, router, loadCases]);

  const handleCreateCase = async (input: { title: string; description: string }) => {
    const res = await apiClient.createCase(input);
    notify('success', 'Investigation case created.');
    router.push(`/cases/${res.case.id}`);
  };

  const handleToggleArchive = async (item: CaseSummaryDTO) => {
    try {
      await apiClient.updateCase(item.id, { isArchived: !item.isArchived });
      notify('success', item.isArchived ? 'Case restored.' : 'Case archived.');
      await loadCases();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update case.');
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    try {
      await apiClient.deleteCase(caseId);
      setCases((prev) => prev.filter((c) => c.id !== caseId));
      notify('success', 'Case deleted permanently.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete case.');
    }
  };

  if (authLoading || (!user && loading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
      </div>
    );
  }

  const filteredCases =
    statusFilter === 'all' ? cases : cases.filter((c) => c.status === statusFilter);

  const highRiskCount = cases.filter((c) => c.status === 'high_risk').length;
  const openCount = cases.filter((c) => c.status === 'open' || c.status === 'investigating').length;

  return (
    <div className="min-h-screen bg-slate-950">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Investigation Cases
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Isolate suspicious chats, screenshots, invoices, URLs, and UPI requests into structured forensic cases.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" />
            <span>New Investigation Case</span>
          </button>
        </div>

        {/* Summary Metrics */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Visible Cases</span>
              <FolderOpen className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{cases.length}</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active / Investigating</span>
              <FileWarning className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{openCount}</p>
          </div>

          <div className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-4">
            <div className="flex items-center justify-between text-xs text-rose-200">
              <span>High Risk / Likely Scam</span>
              <ShieldAlert className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-rose-100">{highRiskCount}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'open', 'investigating', 'high_risk', 'resolved'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition ${
                    statusFilter === st
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              )
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-500"
            />
            <span>Show archived cases</span>
          </label>
        </div>

        {/* Case Grid */}
        {loading ? (
          <div className="mt-10 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
          </div>
        ) : filteredCases.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-12 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-slate-600" />
            <h3 className="mt-3 text-base font-semibold text-white">No cases found</h3>
            <p className="mt-1 text-sm text-slate-400">
              Start a new investigation case to upload suspicious messages, invoices, or URLs.
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Plus className="h-4 w-4" />
              <span>Create First Case</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {filteredCases.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/75 p-5 transition hover:border-slate-700"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={item.status} />
                      {item.isArchived && (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                          Archived
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-slate-300">
                      {item.riskScore !== null
                        ? `Risk ${item.riskScore}/100`
                        : 'Pending analysis'}
                    </span>
                  </div>

                  <Link
                    href={`/cases/${item.id}`}
                    className="mt-3 block text-base font-semibold text-white hover:text-sky-300"
                  >
                    {item.title}
                  </Link>

                  {item.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3.5">
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span>{item.evidenceCount ?? 0} evidence</span>
                    <span>•</span>
                    <span>{item.signalCount ?? 0} signals</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(item)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title={item.isArchived ? 'Restore case' : 'Archive case'}
                    >
                      {item.isArchived ? (
                        <ArchiveRestore className="h-4 w-4" />
                      ) : (
                        <Archive className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCase(item.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                      title="Delete case"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <Link
                      href={`/cases/${item.id}`}
                      className="ml-1 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-slate-700"
                    >
                      <span>Open Workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <CreateCaseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateCase}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
