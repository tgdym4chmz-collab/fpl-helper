// The "Transfers" tab: who to sell, who to buy, or whether to roll.

import { esc, price, ukDateTime } from '../format.js';
import { suggestTransfers } from '../model/transfers.js';
import { explainPlayer } from '../model/explain.js';
import { mySquad, loadSettings, saveSettings, clearSettings } from '../settings.js';
import { fixtureChips } from './squad.js';
import { namesFor } from './lineup.js';
import { marketTrend, marketMovers, nextPriceChange, TREND_TEXT } from '../model/market.js';
import { compareCard, bindCompare } from './compare.js';
import { draftCard, bindDraft } from './draft.js';
import { decisionProjections, modeControl, bindModeControl, modeNote } from '../prefs.js';

const state = { position: 'ALL' };

const sign = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
const teamShort = (ctx, p) => ctx.teamsById.get(p.team)?.short_name || '?';
const label = (ctx, p) => `${esc(p.web_name)} <span class="muted">${teamShort(ctx, p)}</span>`;

function playerChoiceText(ctx, p) {
  return `${p.web_name} — ${teamShort(ctx, p)} ${p.position} £${(p.now_cost / 10).toFixed(1)}m`;
}

function horizonXp(ctx, p) {
  const proj = ctx.proj.get(p.id);
  return proj ? proj.total : 0;
}

function moveDetail(ctx, m) {
  const names = namesFor(ctx);
  const gw = ctx.projFrom;
  const outEx = explainPlayer(m.out, ctx.proj.get(m.out.id), gw, names, ctx.W);
  const inEx = explainPlayer(m.in, ctx.proj.get(m.in.id), gw, names, ctx.W);
  const outWhy = outEx.risks.length ? outEx.risks[0] : `projected ${horizonXp(ctx, m.out).toFixed(1)} pts over GW${ctx.projFrom}–${ctx.projTo}`;
  const inWhy = [`projected ${horizonXp(ctx, m.in).toFixed(1)} pts over GW${ctx.projFrom}–${ctx.projTo}`, ...inEx.reasons.slice(0, 2)].join('; ');
  const inRisk = inEx.risks.length ? `<div class="risk small">⚠️ ${esc(inEx.risks.join('; '))}</div>` : '';
  return `
    <div class="move">
      <div><span class="sell">OUT</span> ${label(ctx, m.out)} <span class="muted small">${esc(outWhy)}</span></div>
      <div><span class="buy">IN</span> ${label(ctx, m.in)} ${price(m.in.now_cost)} <span class="muted small">${esc(inWhy)}</span></div>
      ${inRisk}
      <div class="fixtures-row">${fixtureChips(ctx, m.in.team, ctx.projFrom, ctx.projTo - ctx.projFrom + 1)}</div>
    </div>`;
}

function gainCells(r) {
  return `<td class="num">${sign(r.gain1)}</td><td class="num">${sign(r.gain3)}</td><td class="num">${sign(r.gain6)}</td>`;
}

function recommendation(ctx, my, res) {
  const c = res.choice;
  const W = ctx.W;
  const roll = res.options[0];
  const best = res.options.filter((o) => o.n > 0).sort((a, b) => b.net - a.net)[0];
  if (c.n === 0) {
    const why = best
      ? `The best move (${best.result.moves.map((m) => `${esc(m.out.web_name)} → ${esc(m.in.web_name)}`).join(', ')}) gains ${best.result.weighted.toFixed(1)} pts${best.hits ? ` but costs a ${best.hitCost}-point hit` : ''}. Saving your transfer is worth more: you'll have <b>${roll.bankedNextWeek}</b> free next week.`
      : 'No transfer improves your team.';
    return `<p class="verdict roll">Roll your transfer${my.ft === 1 ? '' : 's'}</p><p>${why}</p>`;
  }
  const moves = c.result.moves;
  const hitText = c.hits ? ` This includes a <b>${c.hitCost}-point hit</b>; the gain still beats it.` : ' No points hit.';
  const rollText = my.ft >= res.maxFt
    ? ` You already have the maximum ${res.maxFt} free transfers, so rolling would waste one.`
    : '';
  return `
    <p class="verdict">Make ${c.n} transfer${c.n > 1 ? 's' : ''}</p>
    <ol class="todo">${moves.map((m) => `<li>Sell <b>${esc(m.out.web_name)}</b>, buy <b>${esc(m.in.web_name)}</b> (${teamShort(ctx, m.in)}, ${price(m.in.now_cost)})</li>`).join('')}</ol>
    <p>Expected gain: <b>${sign(c.result.gain1)}</b> pts next gameweek, <b>${sign(c.result.gain3)}</b> over 3, <b>${sign(c.result.gain6)}</b> over 6.${hitText}${rollText}</p>
    ${moves.map((m) => moveDetail(ctx, m)).join('')}
    <p class="muted small">After making them, add them under "Transfers already made" below. The Lineup tab will then use your new squad.</p>`;
}

function optionsTable(ctx, res) {
  const rows = res.options.map((o) => {
    const what = o.n === 0 ? 'Roll (no transfer)' : o.result.moves.map((m) => `${esc(m.out.web_name)} → ${esc(m.in.web_name)}`).join('<br>');
    const g = o.result || { gain1: 0, gain3: 0, gain6: 0 };
    return `<tr class="${o === res.choice ? 'chosen' : ''}">
      <td>${what}</td>${gainCells(g)}
      <td class="num">${o.hits ? `−${o.hitCost}` : '0'}</td>
      <td class="num">${o.bankedNextWeek}</td>
      <td class="num"><b>${o.net.toFixed(1)}</b></td></tr>`;
  }).join('');
  return `
    <div class="grid-wrap"><table class="mini wide">
      <thead><tr><th>Option</th><th class="num">1 GW</th><th class="num">3 GW</th><th class="num">6 GW</th><th class="num">Hit</th><th class="num" title="Free transfers next week">FT next</th><th class="num" title="Weighted gain − hits + value of free transfers saved">Score</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="muted small">Score = gain over ${ctx.W.decisionHorizon} gameweeks (later weeks count a bit less) − hits + ${ctx.W.savedTransferValue} for each free transfer you'll have next week. Highest score wins.</p>`;
}

function singlesList(ctx, res) {
  const list = res.singles.filter((s) => state.position === 'ALL' || s.moves[0].out.position === state.position).slice(0, 12);
  if (!list.length) return '<p class="muted">No transfers found.</p>';
  return `<div class="grid-wrap"><table class="mini wide">
    <thead><tr><th>Out → In</th><th class="num">Price</th><th class="num">1 GW</th><th class="num">3 GW</th><th class="num">6 GW</th></tr></thead>
    <tbody>${list.map((s) => {
      const m = s.moves[0];
      return `<tr><td>${esc(m.out.web_name)} → <b>${esc(m.in.web_name)}</b> <span class="muted">${teamShort(ctx, m.in)}</span></td><td class="num">${price(m.in.now_cost)}</td>${gainCells(s)}</tr>`;
    }).join('')}</tbody></table></div>`;
}

function myNumbers(ctx, my) {
  const s = my.settings;
  const squadOpts = my.squad.map((p) => `<option value="${p.id}">${esc(p.web_name)} (${p.position})</option>`).join('');
  const allOpts = ctx.bootstrap.players
    .filter((p) => p.can_select && !p.removed)
    .map((p) => `<option value="${esc(playerChoiceText(ctx, p))}"></option>`)
    .join('');
  const madeList = my.made.map((m, i) => `<li>${esc(ctx.playersById.get(m.out)?.web_name)} → ${esc(ctx.playersById.get(m.in)?.web_name)} <button data-act="remove-made" data-i="${i}" class="link">remove</button></li>`).join('');
  const steps = my.ftEst.steps.slice(-6).map((st) => `GW${st.gw}: had ${st.before}, made ${st.used}${st.chip ? ` (${st.chip})` : ''}${st.hits ? `, ${st.hits} hit` : ''}`).join(' · ');
  const sellRows = my.squad.map((p) => {
    const pr = my.prices.get(p.id);
    const val = my.sellPrices.get(p.id);
    return `<tr><td>${esc(p.web_name)}</td><td class="num">${pr ? price(pr.purchase) : '–'}</td><td class="num">${price(p.now_cost)}</td>
      <td class="num"><input type="number" step="0.1" min="3" max="20" data-sell="${p.id}" value="${(val / 10).toFixed(1)}"></td>
      <td class="muted small">${pr ? pr.source : 'just bought'}</td></tr>`;
  }).join('');
  return `
    <section class="card">
      <h2>Your numbers</h2>
      <p class="muted small">The public FPL data doesn't show these exactly, so they're estimates. Check them against the FPL app and correct them here. Your changes are saved in this browser only and reset after the GW${my.gw} deadline.</p>
      <div class="form-grid">
        <label>Free transfers <input type="number" min="0" max="${my.maxFt}" data-set="ft" value="${my.ftBefore}"></label>
        <label>Bank (£m) <input type="number" step="0.1" min="0" data-set="bank" value="${((s.bank ?? my.bankEst) / 10).toFixed(1)}"></label>
      </div>
      <p class="muted small">Estimated free transfers: <b>${my.ftEst.ft}</b>. Worked out from your history: ${steps}.</p>

      <h3 id="made-transfers">Transfers already made for GW${my.gw}</h3>
      <p class="muted small">FPL only shows your new squad after the deadline. If you've already made transfers, add them here so all the tabs use your real squad. To fix a wrong one, remove it and add the right one.</p>
      ${madeList ? `<ul>${madeList}</ul>` : ''}
      <div class="form-grid">
        <label>Sold <select data-made="out">${squadOpts}</select></label>
        <label>Bought <input list="all-players" data-made="in" placeholder="Start typing a name"></label>
        <button data-act="add-made">Add</button>
      </div>
      <datalist id="all-players">${allOpts}</datalist>

      <details>
        <summary>Selling prices</summary>
        <p class="muted small">You keep half of any price rise (rounded down) and take the whole of any fall. Worked out from what you paid; correct any that don't match the app.</p>
        <div class="grid-wrap"><table class="mini wide"><thead><tr><th>Player</th><th class="num">Paid</th><th class="num">Now</th><th class="num">Sell (£m)</th><th></th></tr></thead><tbody>${sellRows}</tbody></table></div>
      </details>
      <p><button data-act="reset" class="link">Reset everything to estimates</button></p>
    </section>`;
}

function priceWatch(ctx, my, res) {
  const total = ctx.bootstrap.total_players;
  const next = nextPriceChange(ctx.bootstrap.rules.price_change_deadlines);
  const moves = res.choice.result?.moves || [];
  const notes = [];
  for (const m of moves) {
    const t = marketTrend(m.in, total);
    if (t.level === 'up' || t.level === 'up2') notes.push(`<li>💹 <b>${esc(m.in.web_name)}</b> is ${TREND_TEXT[t.level]} (${t.netText} net). Buying before the next price change keeps him at ${price(m.in.now_cost)}.</li>`);
    const o = marketTrend(m.out, total);
    if (o.level === 'down' || o.level === 'down2') notes.push(`<li>📉 <b>${esc(m.out.web_name)}</b> is ${TREND_TEXT[o.level]} (${o.netText} net). Selling before the next price change keeps your selling price.</li>`);
  }
  for (const p of my.squad) {
    if (moves.some((m) => m.out.id === p.id)) continue;
    const t = marketTrend(p, total);
    if (t.level === 'down2') notes.push(`<li>📉 <b>${esc(p.web_name)}</b> (yours) is ${TREND_TEXT[t.level]} (${t.netText} net). Only worth selling early if you were going to sell him anyway.</li>`);
  }
  const mv = marketMovers(ctx.bootstrap.players, total, 5);
  const row = (r) => `<tr><td>${esc(r.p.web_name)} <span class="muted">${teamShort(ctx, r.p)}</span></td><td class="num">${price(r.p.now_cost)}</td><td class="num">${r.netText}</td></tr>`;
  return `<section class="card">
    <h2>Price watch</h2>
    ${notes.length ? `<ul class="small">${notes.join('')}</ul>` : '<p class="small">No price worries for the suggested transfers.</p>'}
    <p class="muted small">Next price change: <b>${next ? ukDateTime(next.toISOString()) : 'unknown'}</b>. Moving early can save £0.1m,
      but waiting until near the deadline means you see more team news first. If you're sure, move early; if not, wait.</p>
    <details><summary>Most bought and sold this gameweek</summary>
      <div class="grid-wrap"><table class="mini wide"><thead><tr><th>Most bought</th><th class="num">Price</th><th class="num">Net</th></tr></thead><tbody>${mv.bought.map(row).join('')}</tbody></table></div>
      <div class="grid-wrap"><table class="mini wide"><thead><tr><th>Most sold</th><th class="num">Price</th><th class="num">Net</th></tr></thead><tbody>${mv.sold.map(row).join('')}</tbody></table></div>
      <p class="muted small">Price changes are a rough guide: FPL's exact rule isn't public.</p>
    </details>
  </section>`;
}

function render(ctx) {
  if (!ctx.team) return `<section class="card"><p>Add your team ID first (see the Squad tab).</p></section>`;
  const my = mySquad(ctx);
  const gws = [];
  for (let gw = ctx.projFrom; gw <= ctx.projTo; gw++) gws.push(gw);
  const res = suggestTransfers({
    squad: my.squad, bank: my.bank, ft: my.ft, sellPrices: my.sellPrices, players: ctx.bootstrap.players,
    proj: decisionProjections(ctx).proj, gws, W: ctx.W, // league-adjusted if league mode is on
    rules: { team_limit: ctx.bootstrap.rules.team_limit, maxFt: my.maxFt },
  });
  const posBtn = (p) => `<option value="${p}" ${state.position === p ? 'selected' : ''}>${p === 'ALL' ? 'All positions' : p}</option>`;

  return `
    <section class="card">
      <h2>GW${my.gw} transfers</h2>
      ${modeControl(ctx)}
      ${modeNote(ctx)}
      <div class="stats-grid">
        <div><span>Free transfers</span><b>${my.ft}</b></div>
        <div><span>Bank</span><b>${price(my.bank)}</b></div>
        <div><span>Hit per extra</span><b>−${ctx.W.hitCost}</b></div>
      </div>
      ${recommendation(ctx, my, res)}
    </section>
    ${priceWatch(ctx, my, res)}
    <section class="card">
      <h2>Options compared</h2>
      ${optionsTable(ctx, res)}
    </section>
    <section class="card">
      <h2>Best single transfers</h2>
      <div class="controls"><label>Selling a <select data-ctl="position">${['ALL', 'GKP', 'DEF', 'MID', 'FWD'].map(posBtn).join('')}</select></label></div>
      ${singlesList(ctx, res)}
      <p class="muted small">Gains are for your whole team (lineup and captain re-picked each week), not just the two players. Only transfers you can afford, within the 3-per-club limit.</p>
    </section>
    ${compareCard(ctx, res.choice.result?.moves?.[0] ? [res.choice.result.moves[0].out.id, res.choice.result.moves[0].in.id] : [res.singles[0]?.moves[0].out.id, res.singles[0]?.moves[0].in.id])}
    ${draftCard(ctx, my)}
    ${myNumbers(ctx, my)}`;
}

function bind(root, ctx, rerender) {
  const gw = ctx.nextEvent?.id;
  const update = (fn) => { const s = loadSettings(gw); fn(s); saveSettings(s); rerender(); };

  bindModeControl(root, rerender);
  bindCompare(root, ctx, rerender);
  bindDraft(root, ctx, rerender);
  root.querySelector('[data-ctl="position"]')?.addEventListener('change', (e) => { state.position = e.target.value; rerender(); });
  root.querySelectorAll('[data-set]').forEach((el) => el.addEventListener('change', () => update((s) => {
    const v = el.value === '' ? null : Number(el.value);
    if (el.dataset.set === 'ft') s.ft = v;
    if (el.dataset.set === 'bank') s.bank = v == null ? null : Math.round(v * 10);
  })));
  root.querySelectorAll('[data-sell]').forEach((el) => el.addEventListener('change', () => update((s) => {
    s.sell = s.sell || {};
    s.sell[el.dataset.sell] = Math.round(Number(el.value) * 10);
  })));
  root.querySelector('[data-act="add-made"]')?.addEventListener('click', () => {
    const out = Number(root.querySelector('[data-made="out"]').value);
    const text = root.querySelector('[data-made="in"]').value;
    const inP = ctx.bootstrap.players.find((p) => playerChoiceText(ctx, p) === text);
    if (!inP) { alert('Pick the player you bought from the list as you type.'); return; }
    if (inP.position !== ctx.playersById.get(out)?.position) { alert('The player you buy must play in the same position as the one you sell.'); return; }
    update((s) => { s.made = [...(s.made || []), { out, in: inP.id }]; });
  });
  root.querySelectorAll('[data-act="remove-made"]').forEach((el) => el.addEventListener('click', () => update((s) => {
    s.made.splice(Number(el.dataset.i), 1);
  })));
  root.querySelector('[data-act="reset"]')?.addEventListener('click', () => { clearSettings(); rerender(); });
}

export const transfersView = { render, bind };
