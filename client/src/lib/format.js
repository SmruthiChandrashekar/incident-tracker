const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

export function formatDateTime(value) {
  return value ? dateTime.format(new Date(value)) : '—';
}

// "5 minutes ago", "yesterday", "3 days ago"
export function timeAgo(value) {
  if (!value) return '—';
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const units = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

// 90061000 ms -> "1d 1h"; 3720000 -> "1h 2m"; 45000 -> "1m"
export function formatDuration(ms) {
  if (ms == null) return '—';
  const minutes = Math.max(1, Math.round(ms / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

// How long since a moment, as a duration: "2h 5m", "3d 4h".
export function durationSince(value) {
  return value ? formatDuration(Date.now() - new Date(value).getTime()) : '—';
}
