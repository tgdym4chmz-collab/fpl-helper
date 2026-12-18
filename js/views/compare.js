// "Compare players": up to 3 players side by side — price, form, chance of
// playing, expected points for each of the next 6 gameweeks, and fixtures.

import { esc, price, setPieces } from '../format.js';
import { marketTrend } from '../model/market.js';

const state = { ids: [] }; // remembered while the page is open

const choiceText = (ctx, p) => `${p.web_name} — ${ctx.teamsById.get(p.team)?.short_name || '?'} ${p.position} £${(p.now_cost / 10).toFixed(1)}m`;

/** @param {number[]} defaults ids to show if you haven't picked any (e.g. the suggested swap) */
export function compareCard(ctx, defaults = []) {
  if (!state.ids.length) state.ids = defaults.filter(Boolean).slice(0, 3);
  const players = state.ids.map((id) => ctx.playersById.get(id)).filter(Boolean);
  const gws = [];
  for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
  const xp = (p, g) => ctx.proj.get(p.id)?.gws[g]?.xp ?? 0;
  const best = (vals, higher = true) => {
    const m = higher ? Math.max(...vals) : Math.min(...vals);
    return vals.map((v) => players.length > 1 && v === m);
  };
  const row = (label, vals, show, higher = true) => {
    const b = vals.every((v) => typeof v === 'number') ? best(vals, higher) : vals.map(() => false);
    return `<tr><th>${label}</th>${vals.map((v, i) => `<td class="num ${b[i] ? 'best' : ''}">${show(v, players[i])}</td>`).join('')}</tr>`;
  };
  const chance = (p) => (p.status === 'a' ? (p.chance_of_playing_next_round ?? 100) : (p.chance_of_playing_next_round ?? 0));
  const fx = (p, g) => {
    const f = ctx.proj.get(p.id)?.gws[g]?.fixtures || [];
    return f.map((m) => { const n = ctx.teamsById.get(m.opponent)?.short_name || '?'; return m.home ? n.toUpperCase() : n.toLowerCase(); }).join('+') || '–';
  };
  const table = players.length ? `<div class="grid-wrap"><table class="mini wide compare">
      <thead><tr><th></th>${players.map((p, i) => `<th><button class="link plink" data-player="${p.id}">${esc(p.web_name)}</button> <button class="link small" data-cmp-remove="${i}" aria-label="Remove ${esc(p.web_name)}">✕</button><br><span class="muted small">${esc(ctx.teamsById.get(p.team)?.short_name)} ${p.position}</span></th>`).join('')}</tr></thead>
      <tbody>
        ${row('Price', players.map((p) => p.now_cost), (v) => price(v), false)}
        ${row(`xP GW${gws[0]}–${gws[gws.length - 1]}`, players.map((p) => gws.reduce((a, g) => a + xp(p, g), 0)), (v) => `<b>${v.toFixed(1)}</b>`)}
        ${row('xP per £1m', players.map((p) => gws.reduce((a, g) => a + xp(p, g), 0) / (p.now_cost / 10)), (v) => v.toFixed(2))}
        ${gws.map((g) => row(`GW${g}`, players.map((p) => xp(p, g)), (v, p) => `${v.toFixed(1)} <span class="muted small">${esc(fx(p, g))}</span>`)).join('')}
        ${row('Chance of playing', players.map(chance), (v) => `${v}%`)}
        ${row('Starts when fit', players.map((p) => Math.round((ctx.proj.get(p.id)?.mins?.pStart ?? 0) * 100)), (v) => `${v}%`)}
        <tr><th>Set pieces</th>${players.map((p) => `<td class="small">${esc(setPieces(p) || '–')}</td>`).join('')}</tr>
        ${row('Yellow cards', players.map((p) => p.yellow_cards ?? 0), (v) => v, false)}
        ${row('Form', players.map((p) => p.form ?? 0), (v) => v.toFixed(1))}
        ${row('Total points', players.map((p) => p.total_points ?? 0), (v) => v)}
        ${row('Owned by', players.map((p) => p.selected_by_percent ?? 0), (v) => `${v}%`, false)}
        ${row('Transfers this week', players.map((p) => marketTrend(p, ctx.bootstrap.total_players).net), (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v / 1000))}k`)}
      </tbody></table></div>` : '<p class="small">Pick a player to start.</p>';
  const opts = ctx.bootstrap.players.filter((p) => p.can_select && !p.removed)
    .map((p) => `<option value="${esc(choiceText(ctx, p))}"></option>`).join('');
  return `<section class="card">
    <h2>Compare players</h2>
    ${table}
    ${players.length < 3 ? `<div class="form-grid"><label>Add a player <input list="cmp-players" data-cmp="add" placeholder="Start typing a name"></label></div>
      <datalist id="cmp-players">${opts}</datalist>` : ''}
    <p class="muted small">Green = best of the players shown. "Owned by" is shown lowest-first as green, because a less-owned player is a differential.
      "Starts when fit" is the model's estimate of how often he starts, from recent and season starts.</p>
  </section>`;
}

export function bindCompare(root, ctx, rerender) {
  root.querySelector('[data-cmp="add"]')?.addEventListener('change', (e) => {
    const p = ctx.bootstrap.players.find((x) => choiceText(ctx, x) === e.target.value);
    if (!p || state.ids.includes(p.id)) return;
    state.ids.push(p.id);
    rerender();
  });
  root.querySelectorAll('[data-cmp-remove]').forEach((b) => b.addEventListener('click', () => {
    state.ids.splice(Number(b.dataset.cmpRemove), 1);
    if (!state.ids.length) state.ids = [0]; // keep it empty rather than refilling with the defaults
    rerender();
  }));
}
