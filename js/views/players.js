// The "Players" tab: every player's predicted points, sortable and filterable,
// so you can find who to buy without knowing their name first.

import { esc, price } from '../format.js';
import { marketTrend } from '../model/market.js';
import { mySquad } from '../settings.js';
import { teamState } from '../model/season.js';
import { fixturesView } from './fixtures.js';
import { shirtSvg } from './kits.js';
import { loadWatch } from '../watch.js';

const PAGE = 40;
const state = { watchOnly: false, view: 'points', pos: 'ALL', maxPrice: '', search: '', weeks: 6, sort: 'xp', fitOnly: true, shown: PAGE };

const n = (v) => Number(v) || 0;
const COLS = {
  name: { label: 'Player', val: (r) => r.p.web_name, text: true },
  price: { label: 'Price', val: (r) => r.p.now_cost },
  next: { label: 'Next', val: (r) => r.next, show: (r) => r.next.toFixed(1) },
  xp: { label: 'Points', val: (r) => r.xp, show: (r) => `<b>${r.xp.toFixed(1)}</b>` },
  value: { label: 'Value', val: (r) => r.value, show: (r) => r.value.toFixed(2) },
  form: { label: 'Form', val: (r) => n(r.p.form), show: (r) => r.p.form ?? '–' },
  own: { label: 'Owned', val: (r) => n(r.p.selected_by_percent), show: (r) => `${r.p.selected_by_percent ?? 0}%` },
  // Stats view
  starts: { label: 'Starts', val: (r) => r.pStart, show: (r) => `${Math.round(r.pStart * 100)}%` },
  mins: { label: 'Mins', val: (r) => r.minsPerStart, show: (r) => Math.round(r.minsPerStart) },
  xg: { label: 'xG', val: (r) => n(r.p.expected_goals_per_90), show: (r) => n(r.p.expected_goals_per_90).toFixed(2) },
  xa: { label: 'xA', val: (r) => n(r.p.expected_assists_per_90), show: (r) => n(r.p.expected_assists_per_90).toFixed(2) },
  dc: { label: 'DC', val: (r) => n(r.p.defensive_contribution_per_90), show: (r) => n(r.p.defensive_contribution_per_90).toFixed(1) },
  cards: { label: 'Yellows', val: (r) => n(r.p.yellow_cards), show: (r) => r.p.yellow_cards ?? 0 },
};
const VIEWS = {
  points: ['name', 'xp', 'next', 'price', 'own', 'form', 'value'],
  stats: ['name', 'xg', 'xa', 'dc', 'starts', 'mins', 'cards'],
};

/** Rows for the table, filtered and sorted. Exported for tests. */
export function playerRows(ctx, opts, mine = new Set()) {
  const from = ctx.projFrom;
  const to = Math.min(from + opts.weeks - 1, ctx.projTo);
  const q = opts.search.trim().toLowerCase();
  const max = opts.maxPrice ? Math.round(Number(opts.maxPrice) * 10) : Infinity;
  const rows = [];
  for (const p of ctx.bootstrap.players) {
    if (p.removed || p.can_select === false) continue;
    if (opts.watch && !opts.watch.has(p.id)) continue;
    if (opts.pos !== 'ALL' && p.position !== opts.pos) continue;
    if (p.now_cost > max) continue;
    if (opts.view === 'stats' && (p.minutes ?? 0) < 270) continue; // per-90 numbers mean little before then
    if (opts.fitOnly && p.status !== 'a' && (p.chance_of_playing_next_round ?? 0) < 75) continue;
    const team = ctx.teamsById.get(p.team);
    if (q && !`${p.web_name} ${p.first_name} ${p.second_name} ${team?.name} ${team?.short_name}`.toLowerCase().includes(q)) continue;
    const pr = ctx.proj.get(p.id);
    let xp = 0;
    for (let g = from; g <= to; g++) xp += pr?.gws[g]?.xp ?? 0;
    rows.push({ p, team, xp, next: pr?.gws[from]?.xp ?? 0, value: xp / (p.now_cost / 10), mine: mine.has(p.id),
      pStart: pr?.mins?.pStart ?? 0, minsPerStart: pr?.mins?.minsPerStart ?? 0 });
  }
  const col = COLS[opts.sort] || COLS.xp;
  rows.sort(col.text ? (a, b) => col.val(a).localeCompare(col.val(b)) : (a, b) => col.val(b) - col.val(a));
  return rows;
}

function render(ctx) {
  const seg = `<div class="seg wide" role="group" aria-label="View">${[['points', 'Predictions'], ['stats', 'Stats'], ['fixtures', 'Fixtures']]
    .map(([k, l]) => `<button data-view="${k}" aria-pressed="${state.view === k}">${l}</button>`).join('')}</div>`;
  if (state.view === 'fixtures') return seg + fixturesView.render(ctx);

  let mine = new Set();
  if (teamState(ctx.meta, ctx.team) === 'ok') {
    try { mine = new Set(mySquad(ctx).squad.filter(Boolean).map((p) => p.id)); } catch { /* no squad yet */ }
  }
  const cols = VIEWS[state.view];
  if (!cols.includes(state.sort)) state.sort = state.view === 'stats' ? 'xg' : 'xp';
  const rows = playerRows(ctx, { ...state, watch: state.watchOnly ? loadWatch() : null }, mine);
  const from = ctx.projFrom;
  const weeksMax = ctx.projTo - from + 1;
  const to = Math.min(from + state.weeks - 1, ctx.projTo);
  const label = (k) => (k === 'xp' ? (to > from ? `GW${from}–${to}` : `GW${from}`) : k === 'next' ? `GW${from}` : COLS[k].label);
  const head = cols.filter((k) => !(k === 'next' && to === from)).map((k) => `<th class="${COLS[k].text ? '' : 'num'}" ${state.sort === k ? 'aria-sort="descending"' : ''}><button class="sort" data-sort="${k}">${label(k)}${state.sort === k ? ' ▾' : ''}</button></th>`).join('');
  const body = rows.slice(0, state.shown).map((r) => {
    const tr = marketTrend(r.p, ctx.bootstrap.total_players);
    const arrow = tr.level ? (tr.level.startsWith('up') ? ' <span class="pos" title="Price may rise">▲</span>' : ' <span class="neg" title="Price may fall">▼</span>') : '';
    const flag = r.p.status !== 'a' ? ` <span class="badge warn" title="${esc(r.p.news)}">${r.p.chance_of_playing_next_round ?? 0}%</span>` : '';
    return `<tr class="${r.mine ? 'me' : ''}"><td><button class="who" data-player="${r.p.id}">${shirtSvg(r.team?.short_name, r.p.position)}<span><b>${esc(r.p.web_name)}</b><small>${esc(r.team?.short_name)} · ${r.p.position}</small></span></button>${flag}</td>
      ${cols.slice(1).filter((k) => !(k === 'next' && to === from)).map((k) => `<td class="num">${k === 'price' ? price(r.p.now_cost) + arrow : COLS[k].show(r)}</td>`).join('')}</tr>`;
  }).join('');
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
  return `${seg}<section class="card">
    <div class="filters">
      <input type="search" data-pf="search" value="${esc(state.search)}" placeholder="Search player or club" aria-label="Search player or club">
      <select data-pf="pos" aria-label="Position">${[['ALL', 'All positions'], ['GKP', 'Goalkeepers'], ['DEF', 'Defenders'], ['MID', 'Midfielders'], ['FWD', 'Forwards']].map(([v, l]) => opt(v, l, state.pos)).join('')}</select>
      <select data-pf="maxPrice" aria-label="Highest price">${opt('', 'Any price', state.maxPrice)}${[4.5, 5, 5.5, 6, 7, 8, 9, 10, 12].map((v) => opt(v, `Up to £${v}m`, state.maxPrice)).join('')}</select>
      ${state.view === 'points' ? `<select data-pf="weeks" aria-label="Gameweeks">${Array.from({ length: weeksMax }, (_, i) => opt(i + 1, i ? `Next ${i + 1} GWs` : `GW${from} only`, state.weeks)).join('')}</select>` : ''}
      <label class="check"><input type="checkbox" data-pf="watchOnly" ${state.watchOnly ? 'checked' : ''}> ★ Watchlist</label>
      <label class="check"><input type="checkbox" data-pf="fitOnly" ${state.fitOnly ? 'checked' : ''}> Fit only</label>
    </div>
    <div class="scroll"><table class="table players"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}">No players match. Try fewer filters.</td></tr>`}</tbody></table></div>
    ${rows.length > state.shown ? `<button class="btn ghost" data-act="more">Show more</button>` : ''}
    <p class="muted small">${state.view === 'points' ? 'Expected points. Tap a heading to sort, or a player for details. Shaded = in your squad. ▲▼ = price likely to change.' : 'xG and xA are expected goals and assists per 90 minutes. DC is defensive contributions per 90: 10 earns a defender 2 points, 12 anyone else. "Starts" is the chance of starting when fit.'}</p>
  </section>`;
}

function bind(root, ctx, rerender) {
  root.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { state.view = b.dataset.view; state.shown = PAGE; rerender(); }));
  if (state.view === 'fixtures') { fixturesView.bind(root, ctx, rerender); return; }
  const again = (focusKey) => {
    rerender();
    if (focusKey) {
      const el = document.querySelector(`[data-pf="${focusKey}"]`);
      if (el) { el.focus(); if (el.setSelectionRange && el.type === 'search') el.setSelectionRange(el.value.length, el.value.length); }
    }
  };
  root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => { state.sort = b.dataset.sort; again(); }));
  root.querySelectorAll('[data-pf]').forEach((el) => {
    const k = el.dataset.pf;
    const ev = k === 'search' ? 'input' : 'change';
    el.addEventListener(ev, () => {
      state[k] = el.type === 'checkbox' ? el.checked : k === 'weeks' ? Number(el.value) : el.value;
      state.shown = PAGE;
      again(ev === 'input' ? k : null);
    });
  });
  root.querySelector('[data-act="more"]')?.addEventListener('click', () => { state.shown += PAGE; again(); });
}

export const playersView = { render, bind };
