'use client';

import React, { useRef, useState } from 'react';
import {
  EVIDENCE_TYPES,
  createTextEvidenceSchema,
  type EvidenceItemDTO,
  type EvidenceType,
} from '@scamcase/shared';
import {
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  QrCode,
  Trash2,
  UploadCloud,
} from 'lucide-react';

const TYPE_META: Record<
  EvidenceType,
  { label: string; placeholder: string; icon: React.ComponentType<{ className?: string }> }
> = {
  chat: {
    label: 'Chat / SMS',
    placeholder:
      'Paste WhatsApp, Telegram, or SMS message (include sender phone/name if visible)...',
    icon: MessageSquare,
  },
  email: {
    label: 'Email',
    placeholder: 'Paste email headers, sender address, subject, and body...',
    icon: Mail,
  },
  url: {
    label: 'URL / Link',
    placeholder: 'https://amaz0n-verify-pay.xyz/refund-hold',
    icon: Link2,
  },
  upi: {
    label: 'UPI / Payment',
    placeholder:
      'Paste UPI payment link (upi://pay?pa=...) or UPI ID (e.g. name@okaxis) and requested amount...',
    icon: QrCode,
  },
  invoice: {
    label: 'Invoice / Doc',
    placeholder: 'Paste invoice text or upload PDF/TXT using the dropzone above...',
    icon: FileText,
  },
  screenshot: {
    label: 'Screenshot',
    placeholder: 'Upload screenshot image above, or paste screenshot OCR notes...',
    icon: ImageIcon,
  },
};

export function EvidenceIntakePanel({
  evidenceItems,
  onAddTextEvidence,
  onUploadFile,
  onDeleteEvidence,
}: {
  evidenceItems: EvidenceItemDTO[];
  onAddTextEvidence: (input: {
    type: EvidenceType;
    rawContent: string;
    eventTimestamp?: string | null;
  }) => Promise<void>;
  onUploadFile: (input: {
    file: File;
    type?: EvidenceType;
    captionText?: string;
    eventTimestamp?: string | null;
  }) => Promise<void>;
  onDeleteEvidence: (evidenceId: string) => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadType, setUploadType] = useState<EvidenceType>('screenshot');
  const [uploadCaption, setUploadCaption] = useState('');

  const [textType, setTextType] = useState<EvidenceType>('chat');
  const [rawContent, setRawContent] = useState('');
  const [eventDateTime, setEventDateTime] = useState('');
  const [submittingText, setSubmittingText] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleFilesSelected = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setFormError(null);
    setUploading(true);
    try {
      await onUploadFile({
        file,
        type: uploadType,
        captionText: uploadCaption.trim() || undefined,
      });
      setUploadCaption('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitText = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const isoTimestamp = eventDateTime
      ? new Date(eventDateTime).toISOString()
      : undefined;

    const parsed = createTextEvidenceSchema.safeParse({
      type: textType,
      rawContent,
      eventTimestamp: isoTimestamp,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Please enter valid evidence content.');
      return;
    }

    setSubmittingText(true);
    try {
      await onAddTextEvidence(parsed.data);
      setRawContent('');
      setEventDateTime('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add evidence.');
    } finally {
      setSubmittingText(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteEvidence(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Upload & Quick-Add Forms */}
      <div className="space-y-6 lg:col-span-7">
        {/* File Dropzone */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Upload Screenshots &amp; Documents
              </h3>
              <p className="text-xs text-slate-400">
                PNG, JPG, WebP screenshots, PDF invoices, or TXT logs (max 10 MB). AI reads images automatically.
              </p>
            </div>
            <select
              value={uploadType}
              onChange={(e) => setUploadType(e.target.value as EvidenceType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="screenshot">Screenshot</option>
              <option value="invoice">Invoice / PDF</option>
              <option value="email">Email Attachment</option>
              <option value="chat">Chat Export</option>
            </select>
          </div>

          <input
            type="text"
            value={uploadCaption}
            onChange={(e) => setUploadCaption(e.target.value)}
            placeholder="Optional note (e.g., 'Screenshot from Dad's WhatsApp')"
            className="mb-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFilesSelected(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
              dragging
                ? 'border-sky-400 bg-sky-500/10'
                : 'border-slate-700 bg-slate-950/60 hover:border-slate-500 hover:bg-slate-950'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
            {uploading ? (
              <div className="flex items-center gap-2 text-sm text-sky-300">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Uploading &amp; extracting multimodal evidence...</span>
              </div>
            ) : (
              <>
                <UploadCloud className="h-8 w-8 text-sky-400" />
                <p className="mt-2 text-sm font-medium text-slate-200">
                  Drag &amp; drop a file here, or click to browse
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Supports PNG, JPG, WebP, PDF, TXT
                </p>
              </>
            )}
          </div>
        </div>

        {/* Paste Text / URL / UPI Form */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-sm font-semibold text-white">
            Quick-Add Message, URL, Invoice Text, or UPI Request
          </h3>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {EVIDENCE_TYPES.filter((t) => t !== 'screenshot').map((t) => {
              const Icon = TYPE_META[t].icon;
              const active = textType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTextType(t)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{TYPE_META[t].label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmitText} className="mt-4 space-y-3">
            <textarea
              rows={4}
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
              placeholder={TYPE_META[textType].placeholder}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              required
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-400">Event time (optional):</label>
                <input
                  type="datetime-local"
                  value={eventDateTime}
                  onChange={(e) => setEventDateTime(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submittingText}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
              >
                {submittingText ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>Add to Case</span>
              </button>
            </div>
          </form>

          {formError && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {formError}
            </div>
          )}
        </div>
      </div>

      {/* Right: Collected Evidence List */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Collected Evidence ({evidenceItems.length})
          </h3>
          <span className="text-xs text-slate-400">Chronological order</span>
        </div>

        {evidenceItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-8 text-center">
            <p className="text-sm text-slate-400">No evidence added yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a screenshot/PDF or paste a suspicious message, URL, or UPI request.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {evidenceItems.map((item) => {
              const Icon = TYPE_META[item.type]?.icon ?? FileText;
              const preview = (item.extractedText || item.rawContent || 'Uploaded file').slice(
                0,
                160
              );
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium uppercase text-sky-300">
                        <Icon className="h-3 w-3" />
                        {item.type}
                      </span>
                      {item.hasEmbedding && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                          Vectorized
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => void handleDelete(item.id)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 disabled:opacity-50"
                      title="Remove evidence"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-300">
                    {preview}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                    <span>
                      {new Date(item.eventTimestamp ?? item.createdAt).toLocaleString()}
                    </span>
                    {item.extractedEntities.urls.length > 0 && (
                      <span className="text-amber-300">
                        • {item.extractedEntities.urls.length} URL(s)
                      </span>
                    )}
                    {item.extractedEntities.upiIds.length > 0 && (
                      <span className="text-rose-300">
                        • {item.extractedEntities.upiIds.length} UPI ID(s)
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
