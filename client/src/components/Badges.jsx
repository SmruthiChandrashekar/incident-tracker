import { SOURCES, statusLabel } from '../lib/incidents.js';

const SEVERITY_STYLES = {
  SEV1: 'bg-red-600 text-white',
  SEV2: 'bg-orange-500 text-white',
  SEV3: 'bg-amber-200 text-amber-900',
  SEV4: 'bg-slate-200 text-slate-700',
};

const STATUS_STYLES = {
  open: 'bg-red-50 text-red-700 ring-red-200',
  investigating: 'bg-amber-50 text-amber-800 ring-amber-200',
  identified: 'bg-sky-50 text-sky-800 ring-sky-200',
  monitoring: 'bg-violet-50 text-violet-800 ring-violet-200',
  resolved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};

export function SeverityBadge({ severity }) {
  return (
    <span
      className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLES[severity]}`}
    >
      {severity}
    </span>
  );
}

export function StatusBadge({ status }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}

const HEALTH = {
  up: { dot: 'bg-emerald-500', label: 'Up' },
  degraded: { dot: 'bg-amber-400', label: 'Degraded' },
  down: { dot: 'bg-red-500', label: 'Down' },
  unknown: { dot: 'bg-slate-300', label: 'Unknown' },
};

export function HealthDot({ status = 'unknown' }) {
  const { dot, label } = HEALTH[status] ?? HEALTH.unknown;
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className={`h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

// Marks incidents that a detector opened, e.g. "Health check". Nothing for manual ones.
export function SourceBadge({ source }) {
  if (!source || source === 'manual') return null;
  return (
    <span
      title="Opened automatically"
      className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200"
    >
      {SOURCES[source] ?? source}
    </span>
  );
}
