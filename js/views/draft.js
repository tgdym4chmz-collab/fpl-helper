// "Plan your own transfers": try out transfers for the coming gameweeks and see
// what they do to your expected points, bank and free transfers. Saved in this
// browser only.

import { esc, price } from '../format.js';
import { simulateDraft } from '../model/draft.js';
import { weeklyAdvice } from '../model/advice.js';
import { chipProjection } from './chips.js';
import { mySquad } from '../settings.js';

/** The site's own plan (this week's transfers and the ones after), as draft moves. */
function sitePlan(ctx) {
  const my = mySquad(ctx);
  const a = weeklyAdvice(ctx, ctx.W, {
    squad: my.squad, ft: my.ft, bank: my.bank, sellPrices: my.sellPrices,
    proj: chipProjection(ctx).proj, aheadWeeks: ctx.projTo - ctx.projFrom,
  });
  if (!a) return { moves: [], skipped: [] };
  const moves = a.transfers.moves.map((m) => ({ gw: a.gw, out: m.out, in: m.in }));
  const skipped = [];
  for (const st of a.ahead) {
    if (st.chip === 'freehit' || st.chip === 'wildcard' || st.rebuilt) { skipped.push(st.gw); continue; }
    for (const m of st.moves) moves.push({ gw: st.gw, out: m.out, in: m.in });
  }
  return { moves, skipped };
}

const KEY = 'fpl-helper-draft';
const ui = { gw: null };

const label = (ctx, p) => `${p.web_name} — ${ctx.teamsById.get(p.team)?.short_name || '?'} ${p.position} £${(p.now_cost / 10).toFixed(1)}m`;

function load(ctx) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (d.season !== ctx.season) return { season: ctx.season, moves: [] };
    d.moves = (d.moves || []).filter((m) => m.gw >= ctx.projFrom); // drop weeks that have gone
    return d;
  } catch { return { season: ctx.season, moves: [] }; }
}
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked */ } }

/** @param {object} my  your squad (from mySquad) */
export function draftCard(ctx, my) {
  const d = load(ctx);
  const gws = [];
  for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
  if (!ui.gw || !gws.includes(ui.gw)) ui.gw = gws[0];
  const sim = simulateDraft({
    squad: my.squad, bank: my.bank, ft: my.ft, maxFt: my.maxFt, sellPrices: my.sellPrices,
    moves: d.moves, proj: ctx.proj, gws, playersById: ctx.playersById,
    hitCost: ctx.W.hitCost, teamLimit: ctx.bootstrap.rules.team_limit,
  });
  const before = sim.weeks.find((w) => w.gw === ui.gw - 1)?.squad ?? my.squad;
  const diff = sim.total - sim.baseTotal;
  const sign = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;

  const rows = sim.weeks.map((w) => `<tr>
    <td>GW${w.gw}</td>
    <td>${w.moves.length ? w.moves.map((m) => `${esc(m.outName)} → <b>${esc(m.inName)}</b> <button class="link small" data-draft-remove="${d.moves.findIndex((x) => x.gw === m.gw && x.out === m.out && x.in === m.in)}" aria-label="Remove ${esc(m.outName)} to ${esc(m.inName)}">✕</button>`).join('<br>') : '<span class="muted">Roll</span>'}</td>
    <td class="num">${w.ftBefore}</td>
    <td class="num">${w.hits ? `<span class="down">−${w.hits * ctx.W.hitCost}</span>` : '–'}</td>
    <td class="num">${price(w.bank)}</td>
    <td class="num"><b>${w.xp.toFixed(1)}</b></td>
    <td class="num ${w.xp - w.base >= 0 ? 'up' : 'down'}">${sign(w.xp - w.base)}</td>
  </tr>`).join('');

  const options = ctx.bootstrap.players.filter((p) => p.can_select !== false && !p.removed)
    .map((p) => `<option value="${esc(label(ctx, p))}"></option>`).join('');

  return `<section class="card draft">
    <h2>Plan your own transfers</h2>
    <p class="muted small">Try out transfers for the next ${gws.length} gameweeks. The site works out your bank, free transfers and any −${ctx.W.hitCost} hits,
      re-picks your best lineup and captain each week, and compares the expected points with making no transfers. Nothing here changes your real team. It's saved in this browser.</p>
    <div class="form-grid">
      <label>Gameweek <select data-draft="gw">${gws.map((g) => `<option value="${g}" ${g === ui.gw ? 'selected' : ''}>GW${g}</option>`).join('')}</select></label>
      <label>Sell <select data-draft="out">${before.map((p) => `<option value="${p.id}">${esc(p.web_name)} (${p.position})</option>`).join('')}</select></label>
      <label>Buy <input list="draft-players" data-draft="in" placeholder="Start typing a name"></label>
      <button data-act="draft-add">Add</button>
    </div>
    <datalist id="draft-players">${options}</datalist>
    ${sim.problems.length ? `<div class="risk small">${sim.problems.map(esc).join('<br>')}</div>` : ''}
    <div class="grid-wrap"><table class="mini wide">
      <thead><tr><th>GW</th><th>Transfers</th><th class="num">Free</th><th class="num">Hit</th><th class="num">Bank</th><th class="num">xP</th><th class="num">vs none</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th colspan="5">Total GW${gws[0]}–${gws[gws.length - 1]}</th><th class="num">${sim.total.toFixed(1)}</th><th class="num ${diff >= 0 ? 'up' : 'down'}">${sign(diff)}</th></tr></tfoot>
    </table></div>
    <p class="small">${d.moves.length
      ? `Your plan is expected to score <b>${Math.abs(diff).toFixed(1)} points ${diff >= 0 ? 'more' : 'fewer'}</b> than making no transfers${sim.hitsTotal ? `, after ${sim.hitsTotal} points of hits` : ''}.
         ${d.moves.length ? '<button class="link" data-act="draft-clear">Clear plan</button>' : ''}`
      : 'Add a transfer above to start, or start from the site\'s plan and change it.'}
      <button class="link" data-act="draft-site">${d.moves.length ? 'Replace with' : 'Start from'} the site's plan</button></p>
    ${d.note ? `<p class="muted small">${esc(d.note)}</p>` : ''}
    <p class="muted small">Selling prices for players you buy in the plan are taken as today's price. Chips aren't included. "xP" includes the captain's double points.</p>
  </section>`;
}

export function bindDraft(root, ctx, rerender) {
  const gwSel = root.querySelector('[data-draft="gw"]');
  if (!gwSel) return;
  gwSel.addEventListener('change', () => { ui.gw = Number(gwSel.value); rerender(); });
  root.querySelector('[data-act="draft-add"]')?.addEventListener('click', () => {
    const out = Number(root.querySelector('[data-draft="out"]').value);
    const text = root.querySelector('[data-draft="in"]').value;
    const inP = ctx.bootstrap.players.find((p) => label(ctx, p) === text);
    if (!inP) { alert('Pick the player to buy from the list as you type.'); return; }
    if (inP.position !== ctx.playersById.get(out)?.position) { alert('The player you buy must play in the same position as the one you sell.'); return; }
    const d = load(ctx);
    d.moves.push({ gw: ui.gw, out, in: inP.id });
    d.note = '';
    save(d);
    rerender();
  });
  root.querySelectorAll('[data-draft-remove]').forEach((b) => b.addEventListener('click', () => {
    const d = load(ctx);
    d.moves.splice(Number(b.dataset.draftRemove), 1);
    d.note = '';
    save(d);
    rerender();
  }));
  root.querySelector('[data-act="draft-site"]')?.addEventListener('click', () => {
    const { moves, skipped } = sitePlan(ctx);
    save({ season: ctx.season, moves, note: skipped.length ? `The site's plan uses a chip in GW${skipped.join(', GW')}; the planner doesn't do chips, so ${skipped.length === 1 ? 'that week is' : 'those weeks are'} left as a roll.` : '' });
    rerender();
  });
  root.querySelector('[data-act="draft-clear"]')?.addEventListener('click', () => { save({ season: ctx.season, moves: [] }); rerender(); });
}
