import type { SignalSeverity } from '@scamcase/shared';

const SEVERITY_STYLES: Record<SignalSeverity, string> = {
  low: 'border-slate-600 bg-slate-800 text-slate-300',
  medium: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  high: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  critical: 'border-rose-500/50 bg-rose-500/20 text-rose-200',
};

export function SeverityBadge({ severity }: { severity: SignalSeverity }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
        SEVERITY_STYLES[severity]
      }`}
    >
      {severity}
    </span>
  );
}
