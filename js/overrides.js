// "I know something the data doesn't": your own team news for a player (for
// example from a press conference), used instead of FPL's until the next
// deadline. Saved in this browser only.

const KEY = 'fpl-helper-news';

export const NEWS_OPTIONS = {
  starts: 'Will start',
  fit: 'Fit, might not start',
  75: '75% chance',
  50: '50% chance',
  25: '25% chance',
  out: 'Out this week',
  long: 'Out for weeks',
};

export function loadOverrides(gw) {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (o.gw === gw && o.players) return o;
  } catch { /* ignore */ }
  return { gw, players: {} };
}

export function saveOverrides(o) {
  localStorage.setItem(KEY, JSON.stringify(o));
}

/** A copy of the player with your news in place of FPL's. */
export function withNews(p, key) {
  const q = { ...p, overridden: key, fplStatus: p.status, fplChance: p.chance_of_playing_next_round };
  if (key === 'starts') return { ...q, status: 'a', chance_of_playing_next_round: 100, news: '', willStart: true };
  if (key === 'fit') return { ...q, status: 'a', chance_of_playing_next_round: 100, news: '' };
  if (key === 'out') return { ...q, status: 'i', chance_of_playing_next_round: 0, news: 'Your news: out this week' };
  if (key === 'long') return { ...q, status: 'i', chance_of_playing_next_round: 0, news: 'Your news: out long-term' };
  const c = Number(key);
  return { ...q, status: 'd', chance_of_playing_next_round: c, news: `Your news: ${c}% chance of playing` };
}

/** All players, with your news applied. */
export function applyOverrides(players, o) {
  const keys = o?.players || {};
  return players.map((p) => (keys[p.id] ? withNews(p, keys[p.id]) : p));
}
