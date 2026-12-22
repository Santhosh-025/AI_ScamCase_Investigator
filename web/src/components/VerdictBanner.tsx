import type { CaseVerdict } from '@scamcase/shared';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';

const VERDICT_CONFIG: Record<
  CaseVerdict,
  {
    title: string;
    subtitle: string;
    container: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  pending: {
    title: 'Investigation Pending',
    subtitle: 'Add suspicious messages, screenshots, URLs, or invoices, then run AI Investigation.',
    container: 'border-slate-700/80 bg-slate-900/70',
    badge: 'bg-slate-800 text-slate-300',
    icon: Clock,
  },
  safe: {
    title: 'Likely Legitimate / Low Risk',
    subtitle: 'No major fraud signals detected, though always verify sensitive actions independently.',
    container: 'border-emerald-500/40 bg-emerald-950/30',
    badge: 'bg-emerald-500/20 text-emerald-300',
    icon: CheckCircle2,
  },
  suspicious: {
    title: 'Suspicious Activity Detected',
    subtitle: 'Pause before paying or sharing OTPs. Review the flagged signals and verification steps below.',
    container: 'border-amber-500/40 bg-amber-950/30',
    badge: 'bg-amber-500/20 text-amber-300',
    icon: AlertTriangle,
  },
  likely_scam: {
    title: 'Likely Scam — Do Not Pay or Click Links',
    subtitle: 'Strong brand impersonation, lookalike domain, or cross-evidence contradictions confirmed.',
    container: 'border-rose-500/50 bg-rose-950/35',
    badge: 'bg-rose-500/25 text-rose-200',
    icon: ShieldAlert,
  },
};

export function VerdictBanner({
  verdict,
  riskScore,
}: {
  verdict: CaseVerdict;
  riskScore: number | null;
}) {
  const cfg = VERDICT_CONFIG[verdict] ?? VERDICT_CONFIG.pending;
  const Icon = cfg.icon;

  return (
    <div className={`rounded-xl border p-4 sm:p-5 ${cfg.container}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className={`mt-0.5 rounded-lg p-2.5 ${cfg.badge}`}>
            <Icon className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-white sm:text-lg">{cfg.title}</h3>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${cfg.badge}`}>
                {verdict.replace('_', ' ')}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-300">{cfg.subtitle}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 rounded-lg border border-slate-800/80 bg-slate-950/70 px-4 py-2.5">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Risk Score
            </div>
            <div className="text-2xl font-bold tabular-nums text-white">
              {riskScore !== null ? `${riskScore}` : '—'}
              <span className="text-sm font-normal text-slate-400">/100</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
