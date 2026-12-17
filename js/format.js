// Small helpers for showing numbers, prices and times in a friendly way (UK time).

const UK = 'Europe/London';

export const price = (tenths) => (tenths == null ? '–' : `£${(tenths / 10).toFixed(1)}m`);

export function ukDateTime(iso) {
  if (!iso) return '–';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: UK,
  }).format(new Date(iso));
}

// "2d 4h 10m" style countdown. Returns null once the time has passed.
export function countdown(iso, now = new Date()) {
  const ms = new Date(iso).getTime() - now.getTime();
  if (ms <= 0) return null;
  const mins = Math.floor(ms / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

// "5 minutes ago", "3 hours ago", "2 days ago"
export function timeAgo(iso, now = new Date()) {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}

export const ordinal = (n) => (n == null ? '–' : n.toLocaleString('en-GB'));

// Stops text from the API being treated as HTML.
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
