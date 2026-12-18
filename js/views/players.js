// The "Players" tab: every player's predicted points, sortable and filterable,
// so you can find who to buy without knowing their name first.

import { esc, price, setPieces } from '../format.js';
import { marketTrend } from '../model/market.js';
import { mySquad } from '../settings.js';
import { teamState } from '../model/season.js';
import { suspensionText } from '../model/discipline.js';

const PAGE = 40;
const state = { pos: 'ALL', maxPrice: '', search: '', weeks: 6, sort: 'xp', fitOnly: true, shown: PAGE };

const COLS = {
  name: { label: 'Player', val: (r) => r.p.web_name, text: true },
  price: { label: 'Price', val: (r) => r.p.now_cost },
  next: { label: 'Next', val: (r) => r.next },
  xp: { label: 'xP', val: (r) => r.xp },
  value: { label: 'Value', val: (r) => r.value },
  form: { label: 'Form', val: (r) => Number(r.p.form) || 0 },
  own: { label: 'Own', val: (r) => Number(r.p.selected_by_percent) || 0 },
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
    if (opts.pos !== 'ALL' && p.position !== opts.pos) continue;
    if (p.now_cost > max) continue;
    if (opts.fitOnly && p.status !== 'a' && (p.chance_of_playing_next_round ?? 0) < 75) continue;
    const team = ctx.teamsById.get(p.team);
    if (q && !`${p.web_name} ${p.first_name} ${p.second_name} ${team?.name} ${team?.short_name}`.toLowerCase().includes(q)) continue;
    const pr = ctx.proj.get(p.id);
    let xp = 0;
    for (let g = from; g <= to; g++) xp += pr?.gws[g]?.xp ?? 0;
    rows.push({ p, team, xp, next: pr?.gws[from]?.xp ?? 0, value: xp / (p.now_cost / 10), mine: mine.has(p.id) });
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
  const rows = playerRows(ctx, state, mine);
  const from = ctx.projFrom;
  const weeksMax = ctx.projTo - from + 1;
  const to = Math.min(from + state.weeks - 1, ctx.projTo);
  const head = Object.entries(COLS).map(([k, c]) => `<th class="${c.text ? '' : 'num'}"><button class="link sort ${state.sort === k ? 'on' : ''}" data-sort="${k}" aria-label="Sort by ${c.label}">${k === 'xp' ? `xP<span class="muted small"> GW${from}${to > from ? `–${to}` : ''}</span>` : c.label}${state.sort === k ? ' ▾' : ''}</button></th>`).join('');
  const body = rows.slice(0, state.shown).map((r) => {
    const tr = marketTrend(r.p, ctx.bootstrap.total_players);
    const arrow = tr.level ? (tr.level.startsWith('up') ? ' <span class="up" title="Price may rise">▲</span>' : ' <span class="down" title="Price may fall">▼</span>') : '';
    const sp = setPieces(r.p);
    const ban = suspensionText(r.p, ctx.played?.get(r.p.team) ?? 0);
    const flag = r.p.status !== 'a' ? ` <span class="badge warn" title="${esc(r.p.news)}">${r.p.chance_of_playing_next_round ?? 0}%</span>` : '';
    return `<tr class="${r.mine ? 'mine' : ''}">
      <td><span class="pos pos-${r.p.position}">${r.p.position}</span> <b>${esc(r.p.web_name)}</b>${r.mine ? ' <span class="badge" title="In your squad">yours</span>' : ''}${flag}${ban ? ` <span title="${esc(ban)}" aria-label="${esc(ban)}">🟨</span>` : ''}
        <div class="muted small">${esc(r.team?.short_name)}${sp ? ` · 🎯 ${esc(sp)}` : ''}</div></td>
      <td class="num">${price(r.p.now_cost)}${arrow}</td>
      <td class="num">${r.next.toFixed(1)}</td>
      <td class="num"><b>${r.xp.toFixed(1)}</b></td>
      <td class="num">${r.value.toFixed(2)}</td>
      <td class="num">${r.p.form ?? '–'}</td>
      <td class="num">${r.p.selected_by_percent ?? 0}%</td>
    </tr>`;
  }).join('');
  return `<section class="card">
    <h2>Player predictions</h2>
    <p class="muted small">Expected points (xP) for every player from the site's points model, using fixtures, form, minutes and team news.
      Tap a column heading to sort. "Next" is next gameweek only. "Value" is xP per £1m. "Own" is how many managers have them (low = a differential).</p>
    <div class="form-grid">
      <label>Position <select data-pf="pos">
        ${['ALL', 'GKP', 'DEF', 'MID', 'FWD'].map((p) => `<option value="${p}" ${state.pos === p ? 'selected' : ''}>${p === 'ALL' ? 'All' : p}</option>`).join('')}
      </select></label>
      <label>Max price (£m) <input type="number" step="0.1" min="3.5" max="16" data-pf="maxPrice" value="${esc(state.maxPrice)}" placeholder="Any"></label>
      <label>Gameweeks <select data-pf="weeks">
        ${Array.from({ length: weeksMax }, (_, i) => i + 1).map((n) => `<option value="${n}" ${state.weeks === n ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
      <label>Search <input type="search" data-pf="search" value="${esc(state.search)}" placeholder="Name or team"></label>
      <label class="check"><input type="checkbox" data-pf="fitOnly" ${state.fitOnly ? 'checked' : ''}> Hide injured / doubtful</label>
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
