import type { CaseStatus } from '@scamcase/shared';

const STATUS_STYLES: Record<CaseStatus, { label: string; classes: string }> = {
  open: {
    label: 'Open',
    classes: 'border-slate-700 bg-slate-800/80 text-slate-200',
  },
  investigating: {
    label: 'Investigating',
    classes: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  high_risk: {
    label: 'High Risk',
    classes: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
  resolved: {
    label: 'Resolved',
    classes: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const cfg = STATUS_STYLES[status] ?? STATUS_STYLES.open;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}
