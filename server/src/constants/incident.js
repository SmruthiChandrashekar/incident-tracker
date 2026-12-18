// Fixed lists used by the Incident model, the input rules and the business logic.

// Lower number = worse. SEV1 means everyone is affected or money is being lost.
export const SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'];

// The order work normally moves through. Which moves are allowed is in STATUS_TRANSITIONS.
export const STATUSES = ['open', 'investigating', 'identified', 'monitoring', 'resolved'];

// Business rule 1: from each status, the statuses it may move to next.
// An incident cannot go from open straight to resolved. resolved -> investigating is a reopen.
export const STATUS_TRANSITIONS = {
  open: ['investigating'],
  investigating: ['identified', 'monitoring', 'resolved'],
  identified: ['investigating', 'monitoring', 'resolved'],
  monitoring: ['investigating', 'resolved'],
  resolved: ['investigating'],
};

// Where an incident came from: a person, or one of the automatic detectors (phase 8).
export const SOURCES = ['manual', 'health_check', 'webhook', 'uptime_kuma'];

export const TIMELINE_TYPES = [
  'created',
  'edited',
  'status_change',
  'severity_change',
  'assignment',
  'note',
  'alert',
  'recovery',
  'reopened',
  'resolved',
];
