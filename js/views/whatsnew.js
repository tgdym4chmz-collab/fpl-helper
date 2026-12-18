// "Since your last visit": what's changed since the data you last looked at.
// Injury news and price changes for your players, and whether the advice
// (transfers, captain) has changed. Saved in this browser only.

import { esc, price, timeAgo } from '../format.js';

const KEY = 'fpl-helper-seen';

function snapshot(ctx, my, a) {
  const players = {};
  for (const p of my.squad) players[p.id] = { news: p.news || '', status: p.status, chance: p.chance_of_playing_next_round, cost: p.now_cost, name: p.web_name };
  return {
    updatedAt: ctx.meta.updatedAt,
    gw: a?.gw ?? null,
    made: my.made.length,
    moves: a ? a.transfers.moves.map((m) => `${m.outName} → ${m.inName}`) : [],
    captain: a?.lineup.captain.name ?? null,
    players,
  };
}

/** The differences between two snapshots, in plain words. */
export function describeChanges(prev, cur) {
  const out = [];
  for (const [id, now] of Object.entries(cur.players)) {
    const was = prev.players[id];
    if (!was) continue;
    if (now.news !== was.news || now.status !== was.status) {
      out.push(now.news ? `📰 <b>${esc(now.name)}</b>: ${esc(now.news)}` : `✅ <b>${esc(now.name)}</b> is no longer flagged`);
    }
    if (now.cost !== was.cost) {
      out.push(`${now.cost > was.cost ? '💹' : '📉'} <b>${esc(now.name)}</b> ${now.cost > was.cost ? 'rose' : 'fell'} to ${price(now.cost)}`);
    }
  }
  // Only compare advice for the same gameweek, and only if you haven't changed your squad on the site since.
  if (prev.gw === cur.gw && prev.made === cur.made) {
    if (prev.moves.join() !== cur.moves.join()) {
      out.push(`🔄 Transfer advice changed: ${cur.moves.length ? esc(cur.moves.join(', ')) : 'now save your transfer'} (was ${prev.moves.length ? esc(prev.moves.join(', ')) : 'save your transfer'})`);
    }
    if (prev.captain && cur.captain && prev.captain !== cur.captain) {
      out.push(`🔄 Captain changed: <b>${esc(cur.captain)}</b> (was ${esc(prev.captain)})`);
    }
  }
  return out;
}

export function whatsNewCard(ctx, my, a) {
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* start again */ }
  const cur = snapshot(ctx, my, a);
  // "previous" = what you saw from the last DIFFERENT data update.
  if (store.current && store.current.updatedAt !== cur.updatedAt) store.previous = store.current;
  store.current = cur;
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage full or blocked */ }
  if (!store.previous) return '';
  const changes = describeChanges(store.previous, cur);
  const since = timeAgo(store.previous.updatedAt);
  return `<section class="card whatsnew">
    <h2>Since your last visit <span class="muted small">(compared with the data you saw from ${since})</span></h2>
    ${changes.length ? `<ul class="small">${changes.map((c) => `<li>${c}</li>`).join('')}</ul>` : '<p class="small">Nothing important has changed for your team. The plan below still stands.</p>'}
  </section>`;
}
