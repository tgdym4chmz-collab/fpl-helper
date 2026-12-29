// "My team": the answer for this week on one screen. What to do, who to pick,
// and what's coming next. Everything here comes from one plan (js/planner.js).

import { esc, price, timeAgo, countdown } from '../format.js';
import { mySquad, loadSettings, saveSettings } from '../settings.js';
import { currentPlan } from '../planner.js';
import { lineupFor, lineupPoints } from '../model/gameplan.js';
import { swapLineup } from '../model/lineup.js';
import { rateTeam } from '../model/rating.js';
import { CHIP_LABELS } from '../model/chips.js';
import { marketTrend } from '../model/market.js';
import { renderPitch } from './pitch.js';
import { shirtSvg } from './kits.js';
import { reviewCard } from './review.js';

const state = { show: 'plan', swapIn: null, swapOut: null, swapOpen: false };
let shown = null;

const nm = (ctx, id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
const clubOf = (ctx, id) => ctx.teamsById.get(ctx.playersById.get(id)?.team)?.short_name ?? '';
export const xpOf = (ctx, id, gw) => ctx.proj.get(id)?.gws[gw]?.xp ?? 0;

/** One transfer as "shirt OUT → shirt IN". */
export function moveRow(ctx, m, gw, weeks = 6) {
  const side = (id, cls, word) => {
    const p = ctx.playersById.get(id);
    return `<button class="mv ${cls}" data-player="${id}">${shirtSvg(clubOf(ctx, id), p.position)}
      <span><small>${word}</small><b>${esc(p.web_name)}</b><small>${esc(clubOf(ctx, id))} · ${price(p.now_cost)}</small></span></button>`;
  };
  let gain = 0;
  const n = Math.min(gw + weeks - 1, ctx.projTo) - gw + 1;
  for (let g = gw; g < gw + n; g++) gain += xpOf(ctx, m.in, g) - xpOf(ctx, m.out, g);
  // A downgrade is there to pay for another move, so show the money it frees up instead.
  const freed = ctx.playersById.get(m.out).now_cost - ctx.playersById.get(m.in).now_cost;
  const gainText = gain < 0 && freed > 0
    ? `<span class="mv-gain">${price(freed)}<small>freed up</small></span>`
    : `<span class="mv-gain ${gain >= 0 ? 'pos' : 'neg'}">${gain >= 0 ? '+' : '−'}${Math.abs(gain).toFixed(1)}<small>pts, ${n} GW${n === 1 ? '' : 's'}</small></span>`;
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

export function deadlinePassed(ctx) {
  return `<section class="card hero"><h2>The GW${ctx.nextEvent.id} deadline has passed</h2>
    <p>Nothing more to do. The site picks up your new team at the next data update, usually within the hour, and then shows your GW${ctx.nextEvent.id + 1} plan.</p></section>`;
}

const CHIP_DO = {
  freehit: (gw) => `Pick the 15 players on the pitch below, whatever team you have now. It's for GW${gw} only: your normal team comes back afterwards.`,
  wildcard: () => 'Change your team to the 15 players below. This is permanent, and all the transfers are free.',
  bboost: () => 'Your four bench players score points too this week.',
  '3xc': () => 'Your captain scores triple points instead of double.',
};

function hero(ctx, my, res, own) {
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
      <p>${chipDone && own ? `Your team is expected to score ${own.xp.toFixed(0)}, against ${w.xp.toFixed(0)} for the site's. <a class="link" style="margin:0" href="#check">See how to improve it</a>.` : CHIP_DO[w.chip]?.(w.gw) ?? ''}${isFh && w.ftBefore && !chipDone ? ` Don't make normal transfers this week. Your ${w.ftBefore} free transfer${w.ftBefore === 1 ? ' is' : 's are'} saved for GW${w.gw + 1}.` : ''}</p>
      ${chipDone ? '<button class="link" data-act="chip-undo">Undo</button>' : `<button class="btn" data-act="chip-done">I've done this</button>${isFh ? ' <a class="link" href="#check">I picked a different team</a>' : ''}`}</div></li>`);
  }
  if (!isFh) {
    const hit = w.hits ? `<p class="warn-text">This includes a −${w.hitCost} points hit. The site expects to gain more than that back. In tests on past seasons hits made little difference overall, so it's fine to skip it.</p>` : '';
    if (w.moves.length && w.chip !== 'wildcard') {
      steps.push(`<li class="step"><span class="step-n">${steps.length + 1}</span><div><h3>Make ${w.moves.length === 1 ? 'this transfer' : `these ${w.moves.length} transfers`}</h3>
        ${w.moves.map((m) => moveRow(ctx, m, w.gw)).join('')}${hit}
        <button class="btn" data-act="made">I've done this</button> <a class="link" href="#planner">I did something else</a></div></li>`);
    } else if (!w.chip || w.chip !== 'wildcard') {
      steps.push(`<li class="step"><span class="step-n">${steps.length + 1}</span><div><h3>${my.made.length ? 'No more transfers' : 'Save your transfers'}</h3>
        <p>No move is worth making this week. You'll have <b>${next?.ftBefore ?? Math.min(my.maxFt, my.ft + 1)}</b> free in GW${w.gw + 1}.</p></div></li>`);
    }
  }
  const cap = own?.captain ?? w.captain;
  const capXp = xpOf(ctx, cap, w.gw);
  steps.push(`<li class="step"><span class="step-n">${steps.length + 1}</span><div><h3>Captain ${nm(ctx, cap)}</h3>
    <p>${(capXp * 2).toFixed(1)} expected points as captain. Vice-captain: <b>${nm(ctx, own?.vice ?? w.vice)}</b>.</p></div></li>`);

  // Why, in a sentence or two.
  const why = [];
  const c = plan.cover;
  if (isFh) {
    const chip = ctx.bootstrap.chips.find((x) => x.name === 'freehit' && x.start_event <= w.gw && x.stop_event >= w.gw);
    if (chip && !chipDone && chip.stop_event - w.gw <= 4) why.push(`This Free Hit is lost if you don't use it by GW${chip.stop_event}.`);
    if (!own) why.push(`This team is expected to score ${w.xp.toFixed(0)} points, against ${lineupFor(my.squad, ctx.proj, w.gw, ctx.W).xp.toFixed(0)} for the team you have now.`);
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

/** The few things worth knowing before the deadline: news, rotation, bans and price rises. */
function headsUp(ctx, plan, t) {
  const items = [];
  const link = (id) => `<button class="link plink" data-player="${id}"><b>${nm(ctx, id)}</b></button>`;
  const w = plan.weeks[0];
  for (const id of [...t.starters, ...t.bench]) {
    const p = ctx.playersById.get(id);
    if (p.status !== 'a' || (p.chance_of_playing_next_round ?? 100) < 100) items.push(`${link(id)}: ${esc(p.news || 'might not play')}`);
  }
  for (const id of t.starters) {
    const start = ctx.proj.get(id)?.mins?.pStart ?? 1;
    if (ctx.playersById.get(id).status === 'a' && start < ctx.W.rotationRiskBelow) items.push(`${link(id)} starts only about ${Math.round(start * 10)} in 10 matches. Check the team news.`);
  }
  // Players the plan buys later might get dearer first. (In a Free Hit week you can't buy early.)
  const later = plan.weeks.slice(1).flatMap((x) => x.moves.map((m) => ({ ...m, gw: x.gw })));
  for (const m of w.chip === 'freehit' ? [] : w.moves) if (marketTrend(ctx.playersById.get(m.in), ctx.bootstrap.total_players).level === 'up2') items.push(`${link(m.in)}'s price may go up tonight.`);
  for (const m of later) if (marketTrend(ctx.playersById.get(m.in), ctx.bootstrap.total_players).level === 'up2') items.push(`${link(m.in)}, planned for GW${m.gw}, may go up in price before then.`);
  return items.length ? `<section class="card alertcard"><h2>Before the deadline</h2>${items.slice(0, 5).map((x) => `<p>${x}</p>`).join('')}</section>` : '';
}

/** The best few captains, and how many rivals chose each last time. */
function captains(ctx, t, gw) {
  const rivals = Object.values(ctx.rivals?.managers || {}).filter((m) => m.picks?.length);
  const by = (id) => rivals.filter((m) => m.picks.some((p) => p.element === id && p.is_captain)).length;
  const top = [...t.starters].sort((a, b) => xpOf(ctx, b, gw) - xpOf(ctx, a, gw)).slice(0, 4);
  const max = xpOf(ctx, top[0], gw) * 2 || 1;
  return `<details class="more"><summary>Captain options</summary>${top.map((id) => `<div class="own"><span><button class="link plink" data-player="${id}">${nm(ctx, id)}</button>
    <small>${rivals.length ? `${by(id)} of ${rivals.length} rivals captained last week` : ''}</small></span><span class="bar-bg"><span style="width:${Math.round((xpOf(ctx, id, gw) * 200) / max)}%"></span></span><b>${(xpOf(ctx, id, gw) * 2).toFixed(1)}</b></div>`).join('')}</details>`;
}

/** Small cards for the weeks ahead. */
export function weekCards(ctx, plan, { from = 0, selected = null } = {}) {
  return `<div class="weeks">${plan.weeks.slice(from).map((w) => {
    const what = w.chip === 'freehit' ? 'Free Hit' : w.chip === 'wildcard' ? `Wildcard<br>${w.moves.length} changes` : [w.chip ? CHIP_LABELS[w.chip] : '', w.moves.length ? w.moves.map((m) => `<span class="wk-move">${nm(ctx, m.out)} → <b>${nm(ctx, m.in)}</b></span>`).join('') : w.chip ? '' : 'Save transfer'].filter(Boolean).join('<br>');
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
  // Your own Free Hit team, if you've told the site what it is (on Check a team).
  const own = my.settings.chip === 'freehit' && w.chip === 'freehit' ? my.settings.fh : null;
  const mineNow = own && { ...own, vice: [...own.starters].filter((id) => id !== own.captain).sort((a, b) => xpOf(ctx, b, gw) - xpOf(ctx, a, gw))[0], };
  if (mineNow) mineNow.xp = lineupPoints(own.starters.map((id) => ctx.playersById.get(id)), own.bench.map((id) => ctx.playersById.get(id)), own.captain, mineNow.vice, ctx.proj, gw);
  const view = same ? 'plan' : own && !state.touched ? 'now' : state.show;
  const tags = new Map();
  const mine = new Set(my.squad.map((p) => p.id));
  if (view === 'plan' && w.chip !== 'freehit') for (const m of w.moves) tags.set(m.in, { type: 'in', label: 'NEW' });
  if (view === 'plan' && w.chip === 'freehit') for (const id of [...w.starters, ...w.bench]) if (!mine.has(id)) tags.set(id, { type: 'in', label: 'NEW' });
  if (view === 'now' && w.chip !== 'freehit') for (const m of w.moves) tags.set(m.out, { type: 'out', label: 'SELL' });
  const t = { ...(view === 'plan' ? w : mineNow || now), tags };
  const score = rating(ctx, my);

  return `
    <div class="statbar">
      <div><b class="${score >= 95 ? 'pos' : score >= 88 ? '' : 'neg'}">${score}%</b><span>Team rating</span></div>
      <div><b>${(mineNow || w).xp.toFixed(0)}</b><span>Predicted pts</span></div>
      <div><b>${my.ft}</b><span>Free transfer${my.ft === 1 ? '' : 's'}</span></div>
      <div><b>${price(my.bank)}</b><span>In the bank</span></div>
    </div>
    ${hero(ctx, my, res, mineNow)}
    ${headsUp(ctx, res.plan, mineNow || w)}
    <section class="card pitchcard">
      <div class="hero-head"><h2>GW${gw} team</h2><b class="total">${t.xp.toFixed(1)} pts</b></div>
      ${same ? '' : `<div class="seg" role="group" aria-label="Which team to show">
        <button data-show="plan" aria-pressed="${view === 'plan'}">${own ? "Site's team" : 'Pick this team'}</button><button data-show="now" aria-pressed="${view === 'now'}">${own ? 'My Free Hit team' : 'My team now'}</button></div>`}
      ${renderPitch(ctx, t, gw)}
      ${view === 'plan' ? shoppingList(ctx, w) : ''}
      <p class="more"><a class="link" href="#check">Check a different team from a screenshot</a></p>
      ${captains(ctx, t, gw)}
      ${swapCard(ctx, t, gw)}
    </section>
    <section class="card"><div class="hero-head"><h2>Next weeks</h2><a class="link" href="#planner">Open planner</a></div>${weekCards(ctx, res.plan, { from: 1 })}</section>
    ${reviewCard(ctx)}`;
}

function bind(root, ctx, rerender) {
  const change = (fn) => { const s = loadSettings(ctx.nextEvent.id); fn(s); saveSettings(s); rerender(); };
  const on = (act, fn) => root.querySelector(`[data-act="${act}"]`)?.addEventListener('click', fn);
  on('made', () => change((s) => { s.made = [...(s.made || []), ...shown.weeks[0].moves.map((m) => ({ out: m.out, in: m.in }))]; }));
  on('undo', () => change((s) => { s.made = []; }));
  on('chip-done', () => change((s) => { s.chip = shown.weeks[0].chip; }));
  on('chip-undo', () => change((s) => { delete s.chip; delete s.fh; }));
  root.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => { state.show = b.dataset.show; state.touched = true; const y = scrollY; rerender(); scrollTo(0, y); }));
  root.querySelector('[data-swap]')?.addEventListener('toggle', (e) => { state.swapOpen = e.target.open; });
  root.querySelectorAll('[data-sw]').forEach((s) => s.addEventListener('change', () => { state[s.dataset.sw] = Number(s.value); state.swapOpen = true; const y = scrollY; rerender(); scrollTo(0, y); }));
}

export const teamView = { render, bind };
