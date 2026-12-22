'use client';

import React, { useState } from 'react';
import type { EvidenceItemDTO, SuspiciousSignalDTO } from '@scamcase/shared';
import {
  AlertTriangle,
  Calendar,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  QrCode,
  Search,
  Tag,
  Wallet,
} from 'lucide-react';
import { apiClient, getUploadAssetUrl } from '@/lib/api';

const TYPE_BADGE: Record<string, { label: string; color: string }> = {
  chat: { label: 'Chat / SMS', color: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  email: { label: 'Email', color: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300' },
  url: { label: 'URL', color: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  invoice: { label: 'Invoice / Doc', color: 'border-purple-500/40 bg-purple-500/15 text-purple-300' },
  upi: { label: 'UPI Payment', color: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
  screenshot: { label: 'Screenshot', color: 'border-teal-500/40 bg-teal-500/15 text-teal-300' },
};

function EntityChips({
  label,
  items,
  tone = 'slate',
  icon: Icon,
}: {
  label: string;
  items: string[];
  tone?: 'slate' | 'amber' | 'rose' | 'sky';
  icon: React.ComponentType<{ className?: string }>;
}) {
  if (items.length === 0) return null;

  const toneMap = {
    slate: 'border-slate-700 bg-slate-900 text-slate-200',
    amber: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    rose: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
    sky: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
        <Icon className="h-3 w-3" />
        {label}:
      </span>
      {items.map((val, idx) => (
        <span
          key={`${val}-${idx}`}
          className={`rounded-md border px-2 py-0.5 text-xs ${toneMap[tone]}`}
        >
          {val}
        </span>
      ))}
    </div>
  );
}

export function EvidenceTimelinePanel({
  caseId,
  evidenceItems,
  signals,
}: {
  caseId: string;
  evidenceItems: EvidenceItemDTO[];
  signals: SuspiciousSignalDTO[];
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Array<{
    id: string;
    similarity: number;
  }> | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const signalCountByEvidence = new Map<string, number>();
  for (const sig of signals) {
    for (const eid of sig.evidenceIds) {
      signalCountByEvidence.set(eid, (signalCountByEvidence.get(eid) ?? 0) + 1);
    }
  }

  const similarityMap = new Map<string, number>(
    (searchResults ?? []).map((r) => [r.id, r.similarity])
  );

  const handleVectorSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await apiClient.searchSimilarEvidence(caseId, searchQuery.trim());
      setSearchResults(res.matches.map((m) => ({ id: m.id, similarity: m.similarity })));
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Semantic vector search unavailable.'
      );
    } finally {
      setSearching(false);
    }
  };

  if (evidenceItems.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center">
        <Calendar className="mx-auto h-10 w-10 text-slate-600" />
        <h3 className="mt-3 text-base font-semibold text-white">Timeline is empty</h3>
        <p className="mt-1 text-sm text-slate-400">
          Add screenshots, chats, emails, URLs, or invoices in the Evidence Intake tab to build your chronological timeline.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* pgvector Semantic Cross-Reference Search */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <form onSubmit={handleVectorSearch} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Semantic search across evidence embeddings (e.g., 'Amazon refund fee' or 'iPhone order amount')..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              {searching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Vector Search</span>
            </button>
            {searchResults && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults(null);
                  setSearchError(null);
                }}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-400 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        </form>
        {searchError && <p className="mt-2 text-xs text-amber-300">{searchError}</p>}
      </div>

      {/* Vertical Timeline */}
      <div className="relative space-y-6 pl-6 before:absolute before:bottom-3 before:left-2.5 before:top-3 before:w-0.5 before:bg-slate-800">
        {evidenceItems.map((item, idx) => {
          const badge = TYPE_BADGE[item.type] ?? {
            label: item.type,
            color: 'border-slate-700 bg-slate-800 text-slate-300',
          };
          const signalCount = signalCountByEvidence.get(item.id) ?? 0;
          const vectorMatch = similarityMap.get(item.id);
          const displayTime = item.eventTimestamp ?? item.createdAt;
          const isImage =
            item.fileUrl &&
            /\.(png|jpg|jpeg|webp)$/i.test(item.fileUrl);

          return (
            <div key={item.id} className="relative">
              <div
                className={`absolute -left-6 top-5 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                  signalCount > 0
                    ? 'border-rose-400 bg-rose-950 text-rose-200'
                    : 'border-sky-400 bg-slate-950 text-sky-300'
                }`}
              >
                {idx + 1}
              </div>

              <div
                className={`rounded-2xl border p-5 transition ${
                  vectorMatch !== undefined
                    ? 'border-sky-500/60 bg-slate-900/95 ring-1 ring-sky-500/30'
                    : 'border-slate-800 bg-slate-900/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.color}`}
                    >
                      {badge.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(displayTime).toLocaleString()}
                      {!item.eventTimestamp && ' (upload time)'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {vectorMatch !== undefined && (
                      <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-300">
                        {Math.round(vectorMatch * 100)}% semantic match
                      </span>
                    )}
                    {signalCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-200">
                        <AlertTriangle className="h-3 w-3" />
                        Flagged in {signalCount} signal{signalCount > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>

                {item.extractedEntities.summary && (
                  <p className="mt-2.5 text-xs font-medium text-sky-300">
                    {item.extractedEntities.summary}
                  </p>
                )}

                <div className="mt-3 rounded-xl border border-slate-800/90 bg-slate-950/75 p-3.5 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                  {item.extractedText || item.rawContent || 'No text extracted.'}
                </div>

                {isImage && item.fileUrl && (
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                    <ImageIcon className="h-4 w-4 text-teal-400" />
                    <a
                      href={getUploadAssetUrl(item.fileUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-sky-400 underline hover:text-sky-300"
                    >
                      View uploaded screenshot attachment
                    </a>
                  </div>
                )}

                {/* Extracted Entity Chips */}
                <div className="mt-4 space-y-2 border-t border-slate-800/80 pt-3">
                  <EntityChips
                    label="Claimed Brands"
                    items={item.extractedEntities.claimedBrands}
                    tone="sky"
                    icon={Tag}
                  />
                  <EntityChips
                    label="URLs"
                    items={item.extractedEntities.urls}
                    tone="amber"
                    icon={Globe}
                  />
                  <EntityChips
                    label="UPI IDs"
                    items={item.extractedEntities.upiIds}
                    tone="rose"
                    icon={QrCode}
                  />
                  <EntityChips
                    label="Amounts"
                    items={item.extractedEntities.amounts}
                    tone="amber"
                    icon={Wallet}
                  />
                  <EntityChips
                    label="Phones"
                    items={item.extractedEntities.phoneNumbers}
                    icon={Phone}
                  />
                  <EntityChips
                    label="Emails"
                    items={item.extractedEntities.emails}
                    icon={Mail}
                  />
                  <EntityChips
                    label="Names"
                    items={item.extractedEntities.names}
                    icon={MessageSquare}
                  />
                  {item.extractedEntities.claims.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[11px] font-medium text-slate-400">
                        Key Claims:
                      </span>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-300">
                        {item.extractedEntities.claims.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
