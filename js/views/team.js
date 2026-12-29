// "My team": the answer for this week on one screen. What to do, who to pick,
// and what's coming next. Everything here comes from one plan (js/planner.js).

import { esc, price, timeAgo, countdown } from '../format.js';
import { mySquad, loadSettings, saveSettings } from '../settings.js';
import { currentPlan } from '../planner.js';
import { lineupFor } from '../model/gameplan.js';
import { swapLineup } from '../model/lineup.js';
import { rateTeam } from '../model/rating.js';
import { CHIP_LABELS } from '../model/chips.js';
import { renderPitch } from './pitch.js';
import { shirtSvg } from './kits.js';
import { reviewCard } from './review.js';

const state = { show: 'plan', swapIn: null, swapOut: null, swapOpen: false };
let shown = null;

const nm = (ctx, id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
const clubOf = (ctx, id) => ctx.teamsById.get(ctx.playersById.get(id)?.team)?.short_name ?? '';
export const xpOf = (ctx, id, gw) => ctx.proj.get(id)?.gws[gw]?.xp ?? 0;

/** One transfer as "shirt OUT → shirt IN". */
export function moveRow(ctx, m, gw) {
  const side = (id, cls, word) => {
    const p = ctx.playersById.get(id);
    return `<button class="mv ${cls}" data-player="${id}">${shirtSvg(clubOf(ctx, id), p.position)}
      <span><small>${word}</small><b>${esc(p.web_name)}</b><small>${esc(clubOf(ctx, id))} · ${price(p.now_cost)}</small></span></button>`;
  };
  let gain = 0;
  for (let g = gw; g <= Math.min(gw + 5, ctx.projTo); g++) gain += xpOf(ctx, m.in, g) - xpOf(ctx, m.out, g);
  // A downgrade is there to pay for another move, so show the money it frees up instead.
  const freed = ctx.playersById.get(m.out).now_cost - ctx.playersById.get(m.in).now_cost;
  const gainText = gain < 0 && freed > 0
    ? `<span class="mv-gain">${price(freed)}<small>freed up</small></span>`
    : `<span class="mv-gain ${gain >= 0 ? 'pos' : 'neg'}">${gain >= 0 ? '+' : '−'}${Math.abs(gain).toFixed(1)}<small>pts, 6 GWs</small></span>`;
  return `<div class="move">${side(m.out, 'out', 'Sell')}<span class="mv-arrow" aria-hidden="true">→</span>${side(m.in, 'in', 'Buy')}
${gainText}</div>`;
}

const rateCache = new WeakMap();
function rating(ctx, my) {
  const key = my.squad.map((p) => p.id).join() + my.bank;
  const c = rateCache.get(ctx.proj) || {};
  if (c[key] == null) {
    const gws = [];
    for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
    c[key] = rateTeam({ squad: my.squad, bank: my.bank, sellPrices: my.sellPrices, players: ctx.bootstrap.players, proj: ctx.proj, gws, rules: ctx.bootstrap.rules, W: ctx.W }).score;
    rateCache.set(ctx.proj, c);
  }
  return c[key];
}

function deadlinePassed(ctx) {
  return `<section class="card hero"><h2>The GW${ctx.nextEvent.id} deadline has passed</h2>
    <p>Nothing more to do. The site picks up your new team at the next data update, usually within the hour, and then shows your GW${ctx.nextEvent.id + 1} plan.</p></section>`;
}

const CHIP_DO = {
  freehit: (gw) => `Pick the 15 players on the pitch below, whatever team you have now. It's for GW${gw} only: your normal team comes back afterwards.`,
  wildcard: () => 'Change your team to the 15 players below. This is permanent, and all the transfers are free.',
  bboost: () => 'Your four bench players score points too this week.',
  '3xc': () => 'Your captain scores triple points instead of double.',
};

function hero(ctx, my, res) {
  const { plan } = res;
  const w = plan.weeks[0];
  const next = plan.weeks[1];
  const chipDone = my.settings.chip && my.settings.chip === w.chip;
  const isFh = w.chip === 'freehit';
  const steps = [];

  if (my.made.length) {
    steps.push(`<li class="step done"><span class="step-n">✓</span><div><h3>Transfers made</h3>
      <p>${my.made.map((m) => `${nm(ctx, m.out)} → <b>${nm(ctx, m.in)}</b>`).join(', ')}. <button class="link" data-act="undo">Undo</button></p></div></li>`);
  }
  if (w.chip) {
    steps.push(`<li class="step ${chipDone ? 'done' : 'chip'}"><span class="step-n">${chipDone ? '✓' : '1'}</span><div>
      <h3>${chipDone ? `${CHIP_LABELS[w.chip]} played` : `Play your ${CHIP_LABELS[w.chip]}`}</h3>
      <p>${CHIP_DO[w.chip]?.(w.gw) ?? ''}${isFh && w.ftBefore ? ` Don't make normal transfers this week. Your ${w.ftBefore} free transfer${w.ftBefore === 1 ? ' is' : 's are'} saved for GW${w.gw + 1}.` : ''}</p>
      ${chipDone ? '<button class="link" data-act="chip-undo">Undo</button>' : `<button class="btn" data-act="chip-done">I've done this</button>`}</div></li>`);
  }
  if (!isFh) {
    const hit = w.hits ? `<p class="warn-text">This includes a −${w.hitCost} points hit. The expected gain is bigger, even after a safety margin.</p>` : '';
    if (w.moves.length && w.chip !== 'wildcard') {
      steps.push(`<li class="step"><span class="step-n">${steps.length + 1}</span><div><h3>Make ${w.moves.length === 1 ? 'this transfer' : `these ${w.moves.length} transfers`}</h3>
        ${w.moves.map((m) => moveRow(ctx, m, w.gw)).join('')}${hit}
        <button class="btn" data-act="made">I've done this</button> <a class="link" href="#planner">I did something else</a></div></li>`);
    } else if (!w.chip || w.chip !== 'wildcard') {
      steps.push(`<li class="step"><span class="step-n">${steps.length + 1}</span><div><h3>${my.made.length ? 'No more transfers' : 'Save your transfers'}</h3>
        <p>No move is worth making this week. You'll have <b>${next?.ftBefore ?? Math.min(my.maxFt, my.ft + 1)}</b> free in GW${w.gw + 1}.</p></div></li>`);
    }
  }
  const capXp = xpOf(ctx, w.captain, w.gw);
  steps.push(`<li class="step"><span class="step-n">${steps.length + 1}</span><div><h3>Captain ${nm(ctx, w.captain)}</h3>
    <p>${(capXp * 2).toFixed(1)} expected points as captain. Vice-captain: <b>${nm(ctx, w.vice)}</b>.</p></div></li>`);

  // Why, in a sentence or two.
  const why = [];
  const c = plan.cover;
  if (isFh) {
    const chip = ctx.bootstrap.chips.find((x) => x.name === 'freehit' && x.start_event <= w.gw && x.stop_event >= w.gw);
    if (chip && chip.stop_event - w.gw <= 4) why.push(`This Free Hit is lost if you don't use it by GW${chip.stop_event}.`);
    const own = lineupFor(my.squad, ctx.proj, w.gw, ctx.W).xp;
    why.push(`This team is expected to score ${w.xp.toFixed(0)} points, against ${own.toFixed(0)} for the team you have now.`);
  }
  const star = c && nm(ctx, c.id);
  if (c?.used && !my.made.some((m) => m.in === c.id)) {
    const buy = plan.weeks.find((x) => x.moves.some((m) => m.in === c.id));
    why.push(`${c.owners} of your ${c.of} rivals own <b>${star}</b>${c.captains ? `, and ${c.captains} had ${star} as captain last week` : ''}, so you drop back every time ${star} scores.${buy && buy.gw !== w.gw ? ` The plan buys ${star} for good in GW${buy.gw}.` : ''}`);
  } else if (c && !c.used) {
    why.push(`${c.owners} of your ${c.of} rivals own ${star}, but buying ${star} costs you about ${c.cost.toFixed(0)} points elsewhere over 6 weeks, so the plan doesn't.`);
  }
  why.push(`Over GW${plan.gws[0]}–${plan.gws[plan.gws.length - 1]} this plan is expected to score <b>${(plan.points - plan.doNothing).toFixed(0)} points more</b> than leaving your team alone.`);

  return `<section class="card hero">
    <div class="hero-head"><h2>Your GW${w.gw} plan</h2><span class="muted small">${res.busy ? '<span class="spin"></span> Updating…' : `Data ${esc(timeAgo(ctx.meta.updatedAt))}`}</span></div>
    <ol class="steps">${steps.join('')}</ol>
    <div class="why"><b>Why?</b> ${why.join(' ')}</div>
  </section>`;
}

/** Free Hit or Wildcard: the 15 as a list, easy to copy into the FPL app. */
function shoppingList(ctx, w) {
  if (w.chip !== 'freehit' && w.chip !== 'wildcard') return '';
  const ids = [...w.starters, ...w.bench];
  const cost = ids.reduce((a, id) => a + ctx.playersById.get(id).now_cost, 0);
  const names = { GKP: 'Goalkeepers', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' };
  return `<details class="more" open><summary>The 15 to pick <span class="muted">${price(cost)} total</span></summary>
    ${Object.entries(names).map(([pos, label]) => `<div class="pick-row"><b>${label}</b><span>${ids.filter((id) => ctx.playersById.get(id).position === pos)
    .map((id) => `<button class="link plink" data-player="${id}">${nm(ctx, id)}</button> <small>${clubOf(ctx, id)} ${price(ctx.playersById.get(id).now_cost)}${w.bench.includes(id) ? ', bench' : ''}</small>`).join('<br>')}</span></div>`).join('')}
    <p class="muted small">If you're a little short of money when you enter them, swap a bench player for a cheaper one.</p></details>`;
}

function swapCard(ctx, t, gw) {
  const items = [...t.starters, ...t.bench].map((id) => ({ id, position: ctx.playersById.get(id).position, xp: xpOf(ctx, id, gw), pPlay: 1 }));
  const lu = { starters: items.slice(0, 11), bench: items.slice(11) };
  const inId = lu.bench.some((p) => p.id === state.swapIn) ? state.swapIn : lu.bench[1]?.id;
  const pos = ctx.playersById.get(inId)?.position;
  const able = lu.starters.filter((p) => swapLineup(lu, inId, p.id).ok);
  const outId = able.some((p) => p.id === state.swapOut) ? state.swapOut : able.sort((a, b) => a.xp - b.xp)[0]?.id;
  if (!pos || !outId) return '';
  const d = xpOf(ctx, inId, gw) - xpOf(ctx, outId, gw);
  const opt = (xs, sel) => xs.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${nm(ctx, p.id)} (${p.xp.toFixed(1)})</option>`).join('');
  return `<details class="more" data-swap ${state.swapOpen ? 'open' : ''}><summary>Thinking of a different line-up?</summary>
    <div class="form-row"><label>Start <select data-sw="swapIn">${opt(lu.bench, inId)}</select></label>
      <label>instead of <select data-sw="swapOut">${opt(able, outId)}</select></label></div>
    <p>${Math.abs(d) < 0.3 ? `It makes almost no difference (${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}). Go with your gut.` : d < 0 ? `That's expected to cost you <b>${Math.abs(d).toFixed(1)} points</b>.` : `That's expected to gain <b>${d.toFixed(1)} points</b>.`}
    ${outId === t.captain ? ` You'd need a new captain too.` : ''}</p></details>`;
}

function doubts(ctx, ids) {
  const flagged = ids.map((id) => ctx.playersById.get(id)).filter((p) => p && (p.status !== 'a' || (p.chance_of_playing_next_round ?? 100) < 100));
  if (!flagged.length) return '';
  return `<section class="card alertcard"><h2>Check before the deadline</h2>
    ${flagged.map((p) => `<p><button class="link plink" data-player="${p.id}"><b>${esc(p.web_name)}</b></button> ${esc(p.news || 'might not play')}</p>`).join('')}</section>`;
}

/** Small cards for the weeks ahead. */
export function weekCards(ctx, plan, { from = 0, selected = null } = {}) {
  return `<div class="weeks">${plan.weeks.slice(from).map((w) => {
    const what = w.chip === 'freehit' ? 'Free Hit' : [w.chip ? CHIP_LABELS[w.chip] : '', w.moves.length ? w.moves.map((m) => `<span class="wk-move">${nm(ctx, m.out)} → <b>${nm(ctx, m.in)}</b></span>`).join('') : w.chip ? '' : 'Save transfer'].filter(Boolean).join('<br>');
    return `<${selected == null ? 'a href="#planner"' : 'button'} class="wk ${selected === w.gw ? 'on' : ''}" data-week="${w.gw}">
      <b>GW${w.gw}</b><span>${what}</span><small>C: ${nm(ctx, w.captain)}</small><small>${w.xp.toFixed(0)} pts</small></${selected == null ? 'a' : 'button'}>`;
  }).join('')}</div>`;
}

function render(ctx) {
  if (!countdown(ctx.nextEvent.deadline_time)) return deadlinePassed(ctx) + reviewCard(ctx);
  const my = mySquad(ctx);
  const res = currentPlan(ctx);
  const gw = my.gw;
  shown = res.plan;
  if (!res.plan) {
    return `<section class="card hero"><h2>Your GW${gw} plan</h2><p>${res.error ? esc(res.error) : '<span class="spin"></span> Working out the best plan. This takes a few seconds, or up to a minute on an older phone.'}</p></section>${reviewCard(ctx)}`;
  }
  const w = res.plan.weeks[0];
  const now = lineupFor(my.squad, ctx.proj, gw, ctx.W);
  const same = [...now.starters].sort().join() === [...w.starters].sort().join() && !w.moves.length && w.chip !== 'freehit';
  const view = same ? 'plan' : state.show;
  const tags = new Map();
  const mine = new Set(my.squad.map((p) => p.id));
  if (view === 'plan' && w.chip !== 'freehit') for (const m of w.moves) tags.set(m.in, { type: 'in', label: 'NEW' });
  if (view === 'plan' && w.chip === 'freehit') for (const id of [...w.starters, ...w.bench]) if (!mine.has(id)) tags.set(id, { type: 'in', label: 'NEW' });
  if (view === 'now' && w.chip !== 'freehit') for (const m of w.moves) tags.set(m.out, { type: 'out', label: 'SELL' });
  const t = { ...(view === 'plan' ? w : now), tags };
  const score = rating(ctx, my);

  return `
    <div class="statbar">
      <div><b class="${score >= 95 ? 'pos' : score >= 88 ? '' : 'neg'}">${score}%</b><span>Team rating</span></div>
      <div><b>${w.xp.toFixed(0)}</b><span>Predicted pts</span></div>
      <div><b>${my.ft}</b><span>Free transfer${my.ft === 1 ? '' : 's'}</span></div>
      <div><b>${price(my.bank)}</b><span>In the bank</span></div>
    </div>
    ${hero(ctx, my, res)}
    <section class="card pitchcard">
      <div class="hero-head"><h2>GW${gw} team</h2><b class="total">${t.xp.toFixed(1)} pts</b></div>
      ${same ? '' : `<div class="seg" role="group" aria-label="Which team to show">
        <button data-show="plan" aria-pressed="${view === 'plan'}">Pick this team</button><button data-show="now" aria-pressed="${view === 'now'}">My team now</button></div>`}
      ${renderPitch(ctx, t, gw)}
      ${view === 'plan' ? shoppingList(ctx, w) : ''}
      ${swapCard(ctx, t, gw)}
    </section>
    ${doubts(ctx, [...t.starters, ...t.bench])}
    <section class="card"><div class="hero-head"><h2>Next weeks</h2><a class="link" href="#planner">Open planner</a></div>${weekCards(ctx, res.plan, { from: 1 })}</section>
    ${reviewCard(ctx)}`;
}

function bind(root, ctx, rerender) {
  const change = (fn) => { const s = loadSettings(ctx.nextEvent.id); fn(s); saveSettings(s); rerender(); };
  const on = (act, fn) => root.querySelector(`[data-act="${act}"]`)?.addEventListener('click', fn);
  on('made', () => change((s) => { s.made = [...(s.made || []), ...shown.weeks[0].moves.map((m) => ({ out: m.out, in: m.in }))]; }));
  on('undo', () => change((s) => { s.made = []; }));
  on('chip-done', () => change((s) => { s.chip = shown.weeks[0].chip; }));
  on('chip-undo', () => change((s) => { delete s.chip; }));
  root.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => { state.show = b.dataset.show; const y = scrollY; rerender(); scrollTo(0, y); }));
  root.querySelector('[data-swap]')?.addEventListener('toggle', (e) => { state.swapOpen = e.target.open; });
  root.querySelectorAll('[data-sw]').forEach((s) => s.addEventListener('change', () => { state[s.dataset.sw] = Number(s.value); state.swapOpen = true; const y = scrollY; rerender(); scrollTo(0, y); }));
}

export const teamView = { render, bind };
