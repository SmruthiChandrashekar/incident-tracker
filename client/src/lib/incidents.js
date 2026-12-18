// Labels and rules the screens need. The server enforces the rules; these copies only decide
// which buttons to show, so keep STATUS_TRANSITIONS in step with server/src/constants/incident.js.

export const SEVERITIES = [
  { value: 'SEV1', label: 'SEV1 · Critical', hint: 'Everyone affected or money lost' },
  { value: 'SEV2', label: 'SEV2 · Major', hint: 'A big feature broken for many users' },
  { value: 'SEV3', label: 'SEV3 · Minor', hint: 'Degraded, a workaround exists' },
  { value: 'SEV4', label: 'SEV4 · Cosmetic', hint: 'Typo or visual glitch' },
];

export const STATUSES = [
  { value: 'open', label: 'Open' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'identified', label: 'Identified' },
  { value: 'monitoring', label: 'Monitoring' },
  { value: 'resolved', label: 'Resolved' },
];

export const STATUS_TRANSITIONS = {
  open: ['investigating'],
  investigating: ['identified', 'monitoring', 'resolved'],
  identified: ['investigating', 'monitoring', 'resolved'],
  monitoring: ['investigating', 'resolved'],
  resolved: ['investigating'],
};

export function statusLabel(value) {
  return STATUSES.find((status) => status.value === value)?.label ?? value;
}

export function incidentNumber(incident) {
  return `INC-${incident.number}`;
}

// Where an incident came from. Everything except "manual" was opened by a detector.
export const SOURCES = {
  manual: 'Reported by a person',
  health_check: 'Health check',
  webhook: 'Webhook',
  uptime_kuma: 'Uptime Kuma',
};
