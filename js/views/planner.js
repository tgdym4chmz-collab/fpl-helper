// "Planner": the next six gameweeks, week by week, with other options compared and
// the choices you can change yourself.

import { esc, price, ukDateTime, countdown } from '../format.js';
import { mySquad, loadSettings, saveSettings, clearSettings } from '../settings.js';
import { currentPlan, loadWishes, saveWishes, toggleWish } from '../planner.js';
import { NEWS_OPTIONS, loadOverrides, saveOverrides } from '../overrides.js';
import { CHIP_LABELS } from '../model/chips.js';
import { renderPitch } from './pitch.js';
import { moveRow, weekCards, deadlinePassed } from './team.js';
import { buildIcs } from '../ics.js';

const state = { gw: null, open: {} };
const nm = (ctx, id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
const choice = (ctx, p) => `${p.web_name} (${ctx.teamsById.get(p.team)?.short_name || '?'}, ${p.position}, £${(p.now_cost / 10).toFixed(1)}m)`;

function weekDetail(ctx, plan, w) {
  const ev = ctx.bootstrap.events.find((e) => e.id === w.gw);
  const tags = new Map(w.moves.map((m) => [m.in, { type: 'in', label: 'NEW' }]));
  const moves = w.chip === 'freehit' ? `<p>A one-week team. Your normal squad and ${w.ftBefore} free transfer${w.ftBefore === 1 ? '' : 's'} carry over to GW${w.gw + 1}.</p>`
    : w.moves.length ? w.moves.map((m) => moveRow(ctx, m, w.gw)).join('') : `<p>No transfers. ${plan.weeks.find((x) => x.gw === w.gw + 1) ? `You'll have ${plan.weeks.find((x) => x.gw === w.gw + 1).ftBefore} free next week.` : ''}</p>`;
  return `<div class="hero-head"><h2>GW${w.gw}${w.chip ? ` <span class="badge">${CHIP_LABELS[w.chip]}</span>` : ''}</h2><b class="total">${w.xp.toFixed(1)} pts</b></div>
    <p class="muted small">Deadline ${esc(ukDateTime(ev?.deadline_time))} · ${w.ftBefore} free transfer${w.ftBefore === 1 ? '' : 's'} · ${price(w.bank)} left${w.hits ? ` · −${w.hitCost} hit` : ''}</p>
    ${moves}${renderPitch(ctx, { ...w, tags }, w.gw)}`;
}

function optionsCard(ctx, plan) {
  const best = plan.options.find((o) => o.chosen);
  const label = (o) => `${esc(o.label)}${o.cover ? `, with ${nm(ctx, plan.cover.id)}` : plan.cover && plan.options.some((x) => x.cover) ? `, without ${nm(ctx, plan.cover.id)}` : ''}`;
  const rows = [...plan.options].sort((a, b) => b.chosen - a.chosen || b.points - a.points).map((o) => {
    const d = o.points - best.points;
    return `<div class="opt ${o.chosen ? 'chosen' : ''}"><span>${label(o)}</span><b>${o.points.toFixed(0)}</b><small>${o.chosen ? 'Your plan' : Math.abs(d) < 0.5 ? 'about level' : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`}</small></div>`;
  }).join('');
  const c = plan.cover;
  return `<section class="card"><h2>Options compared</h2>
    <p class="muted small">Expected points over GW${plan.gws[0]}–${plan.gws[plan.gws.length - 1]}, after any hits.</p>
    ${rows}<div class="opt"><span>Leave your team alone</span><b>${plan.doNothing.toFixed(0)}</b><small>−${(plan.points - plan.doNothing).toFixed(1)}</small></div>
    ${c?.used && plan.options.some((o) => !o.chosen && o.points > best.points) ? `<p class="small">Another option scores a touch more on paper, but a gap this small is a coin toss. Yours includes ${nm(ctx, c.id)}, whom ${c.owners} of your ${c.of} rivals own.</p>` : ''}</section>`;
}

const chipSelect = (plan, c) => {
  const weeks = plan.gws.filter((g) => g >= c.start && g <= c.stop);
  if (!weeks.length) return `<b>${c.gw ? `GW${c.gw}` : 'Hold'}</b>`;
  const auto = `${c.choice ? "Planner's choice" : c.gw ? `GW${c.gw} (planned)` : 'Hold (planned)'}`;
  return `<select data-chip="${c.key}" aria-label="When to play ${c.label}"><option value="">${auto}</option>
    ${weeks.map((g) => `<option value="${g}" ${c.choice === g ? 'selected' : ''}>GW${g}</option>`).join('')}<option value="hold" ${c.choice === 'hold' ? 'selected' : ''}>Don't use yet</option></select>`;
};

function chipsCard(ctx, plan) {
  const used = (ctx.team.chips_used || []).map((c) => `${CHIP_LABELS[c.name] || c.name} (GW${c.event})`).join(', ');
  return `<section class="card" id="chips"><h2>Your chips</h2>
    <p class="muted small">Playing one in a different week, or want to see what happens? Change it here and the plan updates.</p>
    ${plan.chips.length ? plan.chips.map((c) => `<div class="opt ${c.gw ? 'chosen' : ''}"><span>${c.label} <small class="muted">usable GW${Math.max(c.start, plan.gw)}–${c.stop}</small></span>${chipSelect(plan, c)}</div>`).join('') : '<p>None left.</p>'}
    ${plan.chips.some((c) => c.hold) ? '<p class="muted small">"Hold" means wait for a double gameweek (teams play twice) or a blank one (teams don\'t play). They haven\'t been announced yet, and that\'s when chips score most. The plan moves them there automatically.</p>' : ''}
    ${used ? `<p class="muted small">Already used: ${used}.</p>` : ''}</section>`;
}

function wishesCard(ctx, my, wishes) {
  const chip = (kind, id, text) => `<span class="wish">${text} ${nm(ctx, id)} <button aria-label="Remove ${nm(ctx, id)}" data-wish="${kind}" data-id="${id}">✕</button></span>`;
  const all = [...wishes.in.map((id) => chip('in', id, 'Get')), ...wishes.keep.map((id) => chip('keep', id, 'Keep')), ...wishes.avoid.map((id) => chip('avoid', id, 'Never buy'))].join('');
  return `<section class="card"><h2>Make it your plan</h2>
    <p class="muted small">Tell the planner what you want and it works everything out again around it.</p>
    ${all ? `<div class="wishes">${all}</div>` : ''}
    <div class="form-row"><label>I want to <select data-new="kind"><option value="in">get</option><option value="keep">keep</option><option value="avoid">never buy</option></select></label>
      <label>Player <input list="all-players" data-new="player" placeholder="Start typing a name"></label><button class="btn" data-act="wish">Add</button></div></section>`;
}

function numbersCard(ctx, my) {
  const s = my.settings;
  const squadOpts = my.squad.map((p) => `<option value="${p.id}">${esc(p.web_name)} (${p.position})</option>`).join('');
  const news = Object.entries(ctx.overrides?.players || {});
  const section = (id, title, body) => `<details class="more" data-open="${id}" ${state.open[id] ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  return `<section class="card" id="numbers"><h2>Correct something</h2>
    <p class="muted small">FPL hides some things until the deadline, so the site estimates them. Changes are saved on this device only and reset after the GW${my.gw} deadline.</p>
    ${section('made', `Transfers I've already made ${my.made.length ? `<span class="badge">${my.made.length}</span>` : ''}`, `
      ${my.made.map((m, i) => `<p>${nm(ctx, m.out)} → <b>${nm(ctx, m.in)}</b> <button class="link" data-act="unmake" data-i="${i}">Remove</button></p>`).join('')}
      <div class="form-row"><label>Sold <select data-made="out">${squadOpts}</select></label><label>Bought <input list="all-players" data-made="in" placeholder="Start typing a name"></label><button class="btn" data-act="add-made">Add</button></div>`)}
    ${section('money', 'Free transfers and bank', `<div class="form-row"><label>Free transfers <input type="number" min="0" max="${my.maxFt}" data-set="ft" value="${my.ftBefore}"></label>
      <label>Bank (£m) <input type="number" step="0.1" min="0" data-set="bank" value="${((s.bank ?? my.bankEst) / 10).toFixed(1)}"></label></div>`)}
    ${section('sell', 'Selling prices', `<p class="muted small">You keep half of any price rise. Correct any that don't match the FPL app.</p>
      <div class="sellgrid">${my.squad.map((p) => `<label>${esc(p.web_name)} <input type="number" step="0.1" min="3" max="20" data-sell="${p.id}" value="${(my.sellPrices.get(p.id) / 10).toFixed(1)}"></label>`).join('')}</div>`)}
    ${section('news', `Team news I've heard ${news.length ? `<span class="badge">${news.length}</span>` : ''}`, `
      ${news.map(([id, k]) => `<p><b>${nm(ctx, Number(id))}</b>: ${esc(NEWS_OPTIONS[k])} <button class="link" data-act="unnews" data-id="${id}">Remove</button></p>`).join('')}
      <div class="form-row"><label>Player <input list="all-players" data-news="player" placeholder="Start typing a name"></label>
      <label>News <select data-news="key">${Object.entries(NEWS_OPTIONS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label><button class="btn" data-act="add-news">Add</button></div>`)}
    <p class="row"><button class="link" data-act="reset">Reset everything</button> <button class="link" data-act="copy">Copy to another device</button> <button class="link" data-act="calendar">Add deadlines to my calendar</button></p>
    <datalist id="all-players">${ctx.originalPlayers.filter((p) => p.can_select && !p.removed).map((p) => `<option value="${esc(choice(ctx, p))}"></option>`).join('')}</datalist></section>`;
}

function render(ctx) {
  if (!countdown(ctx.nextEvent.deadline_time)) return deadlinePassed(ctx);
  const my = mySquad(ctx);
  const res = currentPlan(ctx);
  const wishes = loadWishes(my.gw);
  const { plan } = res;
  const tools = wishesCard(ctx, my, wishes) + numbersCard(ctx, my);
  const status = res.busy ? '<div class="busy" role="status"><span class="spin"></span> Working out your new plan. This takes a few seconds, or up to a minute on an older phone.</div>' : res.error ? `<div class="busy bad">${esc(res.error)}</div>` : '';
  if (!plan) return `${status}${tools}`;
  const w = plan.weeks.find((x) => x.gw === state.gw) || plan.weeks[0];
  return `${status}
    <section class="card pitchcard">${weekCards(ctx, plan, { selected: w.gw })}${weekDetail(ctx, plan, w)}</section>
    ${optionsCard(ctx, plan)}${chipsCard(ctx, plan)}${tools}`;
}

function bind(root, ctx, rerender) {
  const gw = ctx.nextEvent?.id;
  const again = () => { const y = scrollY; rerender(); scrollTo(0, y); };
  const change = (fn) => { const s = loadSettings(gw); fn(s); saveSettings(s); again(); };
  const find = (sel) => {
    const text = root.querySelector(sel).value;
    const p = ctx.originalPlayers.find((x) => choice(ctx, x) === text);
    if (!p) alert('Pick the player from the list as you type.');
    return p;
  };
  const on = (act, fn) => root.querySelectorAll(`[data-act="${act}"]`).forEach((b) => b.addEventListener('click', () => fn(b)));
  root.querySelectorAll('[data-week]').forEach((b) => b.addEventListener('click', () => { const x = root.querySelector('.weeks').scrollLeft; state.gw = Number(b.dataset.week); again(); document.querySelector('.weeks').scrollLeft = x; }));
  root.querySelectorAll('[data-open]').forEach((d) => d.addEventListener('toggle', () => { state.open[d.dataset.open] = d.open; }));
  root.querySelectorAll('[data-chip]').forEach((el) => el.addEventListener('change', () => {
    const w = loadWishes(gw);
    if (el.value === '') delete w.chipAt[el.dataset.chip]; else w.chipAt[el.dataset.chip] = el.value === 'hold' ? 'hold' : Number(el.value);
    if (typeof w.chipAt[el.dataset.chip] === 'number') for (const [k, v] of Object.entries(w.chipAt)) if (k !== el.dataset.chip && v === w.chipAt[el.dataset.chip]) delete w.chipAt[k]; // one chip a week
    saveWishes(w);
    const s = loadSettings(gw);
    if (s.chip) { delete s.chip; saveSettings(s); } // your choice here replaces "I've done this"
    again();
  }));
  root.querySelectorAll('[data-wish]').forEach((b) => b.addEventListener('click', () => {
    const w = loadWishes(gw); w[b.dataset.wish] = w[b.dataset.wish].filter((id) => id !== Number(b.dataset.id)); saveWishes(w); again();
  }));
  on('wish', () => {
    const p = find('[data-new="player"]'); if (!p) return;
    const kind = root.querySelector('[data-new="kind"]').value;
    const own = mySquad(ctx).squad.some((q) => q.id === p.id);
    if (kind === 'keep' && !own) { alert(`You don't own ${p.web_name}.`); return; }
    if (kind === 'in' && own) { alert(`You already own ${p.web_name}. Choose "keep" instead.`); return; }
    if (!loadWishes(gw)[kind].includes(p.id)) toggleWish(gw, kind, p.id);
    again();
  });
  root.querySelectorAll('[data-set]').forEach((el) => el.addEventListener('change', () => change((s) => {
    const v = el.value === '' ? null : Number(el.value);
    if (el.dataset.set === 'ft') s.ft = v; else s.bank = v == null ? null : Math.round(v * 10);
  })));
  root.querySelectorAll('[data-sell]').forEach((el) => el.addEventListener('change', () => change((s) => { s.sell = { ...s.sell, [el.dataset.sell]: Math.round(Number(el.value) * 10) }; })));
  on('add-made', () => {
    const out = Number(root.querySelector('[data-made="out"]').value);
    const p = find('[data-made="in"]'); if (!p) return;
    if (p.position !== ctx.playersById.get(out)?.position) { alert('The player you buy must play in the same position as the one you sell.'); return; }
    change((s) => { s.made = [...(s.made || []), { out, in: p.id }]; });
  });
  on('unmake', (b) => change((s) => { s.made.splice(Number(b.dataset.i), 1); }));
  const news = (fn) => { const o = loadOverrides(gw); fn(o); saveOverrides(o); ctx.recompute(); again(); };
  on('add-news', () => { const p = find('[data-news="player"]'); if (p) news((o) => { o.players[p.id] = root.querySelector('[data-news="key"]').value; }); });
  on('unnews', (b) => news((o) => { delete o.players[b.dataset.id]; }));
  on('reset', () => { if (!confirm('Forget everything you entered for this gameweek?')) return; clearSettings(); saveWishes({ gw, in: [], keep: [], avoid: [], chipAt: {} }); news((o) => { o.players = {}; }); });
  on('copy', async () => {
    const link = `${location.origin}${location.pathname}#import=${encodeURIComponent(btoa(JSON.stringify(loadSettings(gw))))}`;
    try {
      if (navigator.share) await navigator.share({ title: 'FPL Helper settings', url: link });
      else { await navigator.clipboard.writeText(link); alert('Link copied. Open it on your other device.'); }
    } catch { prompt('Copy this link and open it on your other device:', link); }
  });
  on('calendar', () => {
    const ics = buildIcs(ctx.bootstrap.events, { siteUrl: location.origin + location.pathname, season: ctx.season });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'fpl-deadlines.ics' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
}

export const plannerView = { render, bind };
