// The "Players" tab: every player's predicted points, sortable and filterable,
// so you can find who to buy without knowing their name first.

import { esc, price, setPieces } from '../format.js';
import { marketTrend } from '../model/market.js';
import { mySquad } from '../settings.js';
import { teamState } from '../model/season.js';
import { suspensionText } from '../model/discipline.js';
import { loadWatch } from '../watch.js';

const PAGE = 40;
const state = { watchOnly: false, view: 'points', pos: 'ALL', maxPrice: '', search: '', weeks: 6, sort: 'xp', fitOnly: true, shown: PAGE };

const n = (v) => Number(v) || 0;
const COLS = {
  name: { label: 'Player', val: (r) => r.p.web_name, text: true },
  price: { label: 'Price', val: (r) => r.p.now_cost },
  next: { label: 'Next', val: (r) => r.next, show: (r) => r.next.toFixed(1) },
  xp: { label: 'xP', val: (r) => r.xp, show: (r) => `<b>${r.xp.toFixed(1)}</b>` },
  value: { label: 'Value', val: (r) => r.value, show: (r) => r.value.toFixed(2) },
  form: { label: 'Form', val: (r) => n(r.p.form), show: (r) => r.p.form ?? '–' },
  own: { label: 'Own', val: (r) => n(r.p.selected_by_percent), show: (r) => `${r.p.selected_by_percent ?? 0}%` },
  // Stats view
  starts: { label: 'Starts', val: (r) => r.pStart, show: (r) => `${Math.round(r.pStart * 100)}%` },
  mins: { label: 'Mins', val: (r) => r.minsPerStart, show: (r) => Math.round(r.minsPerStart) },
  xg: { label: 'xG/90', val: (r) => n(r.p.expected_goals_per_90), show: (r) => n(r.p.expected_goals_per_90).toFixed(2) },
  xa: { label: 'xA/90', val: (r) => n(r.p.expected_assists_per_90), show: (r) => n(r.p.expected_assists_per_90).toFixed(2) },
  dc: { label: 'DC/90', val: (r) => n(r.p.defensive_contribution_per_90), show: (r) => n(r.p.defensive_contribution_per_90).toFixed(1) },
  cards: { label: 'Yellows', val: (r) => n(r.p.yellow_cards), show: (r) => r.p.yellow_cards ?? 0 },
};
const VIEWS = {
  points: ['name', 'price', 'next', 'xp', 'value', 'form', 'own'],
  stats: ['name', 'starts', 'mins', 'xg', 'xa', 'dc', 'cards'],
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
  let mine = new Set();
  if (teamState(ctx.meta, ctx.team) === 'ok') {
    try { mine = new Set(mySquad(ctx).squad.filter(Boolean).map((p) => p.id)); } catch { /* no squad yet */ }
  }
  const rows = playerRows(ctx, { ...state, watch: state.watchOnly ? loadWatch() : null }, mine);
  const from = ctx.projFrom;
  const weeksMax = ctx.projTo - from + 1;
  const to = Math.min(from + state.weeks - 1, ctx.projTo);
  const cols = VIEWS[state.view];
  if (!cols.includes(state.sort)) state.sort = state.view === 'stats' ? 'starts' : 'xp';
  const head = cols.map((k) => [k, COLS[k]]).map(([k, c]) => `<th class="${c.text ? '' : 'num'}"><button class="link sort ${state.sort === k ? 'on' : ''}" data-sort="${k}" aria-label="Sort by ${c.label}">${k === 'xp' ? `xP<span class="muted small"> GW${from}${to > from ? `–${to}` : ''}</span>` : c.label}${state.sort === k ? ' ▾' : ''}</button></th>`).join('');
  const body = rows.slice(0, state.shown).map((r) => {
    const tr = marketTrend(r.p, ctx.bootstrap.total_players);
    const arrow = tr.level ? (tr.level.startsWith('up') ? ' <span class="up" title="Price may rise">▲</span>' : ' <span class="down" title="Price may fall">▼</span>') : '';
    const sp = setPieces(r.p);
    const ban = suspensionText(r.p, ctx.played?.get(r.p.team) ?? 0);
    const flag = r.p.status !== 'a' ? ` <span class="badge warn" title="${esc(r.p.news)}">${r.p.chance_of_playing_next_round ?? 0}%</span>` : '';
    return `<tr class="${r.mine ? 'mine' : ''}">
      <td><span class="pos pos-${r.p.position}">${r.p.position}</span> <button class="link plink" data-player="${r.p.id}"><b>${esc(r.p.web_name)}</b></button>${r.mine ? ' <span class="badge" title="In your squad">yours</span>' : ''}${flag}${ban ? ` <span title="${esc(ban)}" aria-label="${esc(ban)}">🟨</span>` : ''}
        <div class="muted small">${esc(r.team?.short_name)}${sp ? ` · 🎯 ${esc(sp)}` : ''}</div></td>
      ${cols.slice(1).map((k) => `<td class="num">${k === 'price' ? price(r.p.now_cost) + arrow : COLS[k].show(r)}</td>`).join('')}
    </tr>`;
  }).join('');
  return `<section class="card">
    <h2>Player predictions</h2>
    <p class="muted small">Expected points (xP) for every player from the site's points model, using fixtures, form, minutes and team news.
      Tap a column heading to sort. ${state.view === 'points'
    ? '"Next" is next gameweek only. "Value" is xP per £1m. "Own" is how many managers have them (low = a differential).'
    : '"Starts" is how likely they are to start when fit (watch for rotation over busy periods). "Mins" is minutes per start. Only players with 270+ minutes are shown. xG and xA are expected goals and assists per 90 minutes. "DC/90" is defensive contributions per 90: defenders get 2 points for 10 in a match, midfielders and forwards for 12.'}</p>
    <div class="form-grid">
      <label>Show <select data-pf="view">
        <option value="points" ${state.view === 'points' ? 'selected' : ''}>Predicted points</option>
        <option value="stats" ${state.view === 'stats' ? 'selected' : ''}>Minutes and stats</option>
      </select></label>
      <label>Position <select data-pf="pos">
        ${['ALL', 'GKP', 'DEF', 'MID', 'FWD'].map((p) => `<option value="${p}" ${state.pos === p ? 'selected' : ''}>${p === 'ALL' ? 'All' : p}</option>`).join('')}
      </select></label>
      <label>Max price (£m) <input type="number" step="0.1" min="3.5" max="16" data-pf="maxPrice" value="${esc(state.maxPrice)}" placeholder="Any"></label>
      <label>Gameweeks <select data-pf="weeks">
        ${Array.from({ length: weeksMax }, (_, i) => i + 1).map((n) => `<option value="${n}" ${state.weeks === n ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
      <label>Search <input type="search" data-pf="search" value="${esc(state.search)}" placeholder="Name or team"></label>
      <label class="check"><input type="checkbox" data-pf="fitOnly" ${state.fitOnly ? 'checked' : ''}> Hide injured / doubtful</label>
      <label class="check"><input type="checkbox" data-pf="watchOnly" ${state.watchOnly ? 'checked' : ''}> ★ Watchlist only</label>
    </div>
    <p class="small muted">${rows.length} players match.</p>
    <div class="grid-wrap"><table class="mini wide players-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    ${rows.length > state.shown ? `<p><button data-act="more">Show ${Math.min(PAGE, rows.length - state.shown)} more</button></p>` : ''}
  </section>`;
}

function bind(root, ctx, rerender) {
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
    const ev = k === 'search' || k === 'maxPrice' ? 'input' : 'change';
    el.addEventListener(ev, () => {
      state[k] = el.type === 'checkbox' ? el.checked : k === 'weeks' ? Number(el.value) : el.value;
      state.shown = PAGE;
      again(ev === 'input' ? k : null);
    });
  });
  root.querySelector('[data-act="more"]')?.addEventListener('click', () => { state.shown += PAGE; again(); });
}

export const playersView = { render, bind };
