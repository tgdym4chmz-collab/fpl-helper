// Your watchlist: players you're keeping an eye on (★ in a player's profile).
// Saved in this browser only.

const KEY = 'fpl-helper-watch';

export function loadWatch() {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); }
}

export function toggleWatch(id) {
  const w = loadWatch();
  if (w.has(id)) w.delete(id); else w.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...w])); } catch { /* storage blocked */ }
  return w.has(id);
}
