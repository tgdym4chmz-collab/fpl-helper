// "Check a team": give it a screenshot of any FPL team (or type the names) and see what the
// site thinks: expected points, line-up fixes that cost nothing, and the best swaps.

import { esc, price } from '../format.js';
import { mySquad, loadSettings, saveSettings } from '../settings.js';
import { loadOverrides, saveOverrides } from '../overrides.js';
import { runCheck, currentPlan } from '../planner.js';
import { matchTeam, teamProblem, averageWeek, SHAPE } from '../model/teamcheck.js';
import { lineupFor, lineupPoints } from '../model/gameplan.js';
import { renderPitch } from './pitch.js';
import { moveRow } from './team.js';

const KEY = 'fpl-helper-check';
const state = { busy: '', error: '', result: null, key: '', long: null, wrong: null };

const load = (gw) => { try { const t = JSON.parse(localStorage.getItem(KEY)); if (t?.gw === gw) return t; } catch { /* start again */ } return { gw, starters: [], bench: [], captain: null }; };
const save = (t) => localStorage.setItem(KEY, JSON.stringify(t));
const nm = (ctx, id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
const choice = (ctx, p) => `${p.web_name} (${ctx.teamsById.get(p.team)?.short_name || '?'}, ${p.position}, £${(p.now_cost / 10).toFixed(1)}m)`;
const xp = (proj, id, gw) => proj.get(id)?.gws[gw]?.xp ?? 0;

/** The XI as given if it's legal, otherwise the site's best XI from the same 15. */
function legal(ctx, t) {
  const count = (pos) => t.starters.filter((id) => ctx.playersById.get(id)?.position === pos).length;
  return t.starters.length === 11 && count('GKP') === 1 && count('DEF') >= 3 && count('MID') >= 2 && count('FWD') >= 1;
}

function start(ctx, t, long, rerender) {
  const ids = [...t.starters, ...t.bench];
  const key = JSON.stringify([[...ids].sort(), long, ctx.meta.updatedAt, ctx.overrides?.players]);
  if (state.key === key) return;
  Object.assign(state, { key, result: null, error: '' });
  runCheck(ctx, ids, long ? ctx.projTo : ctx.projFrom).then((r) => { if (state.key === key) { state.result = r; rerender(); } }, (err) => { state.error = err.message; rerender(); });
}

function verdict(share) {
  if (share >= 0.97) return 'Excellent. Close to the best team you could pick.';
  if (share >= 0.92) return 'Good team. A change or two would sharpen it.';
  if (share >= 0.85) return 'Decent, but there are clear upgrades below.';
  return 'Plenty of room to improve. Start with the changes below.';
}

function resultCard(ctx, t, long, isFh) {
  const gw = ctx.projFrom;
  const r = state.result;
  if (!r) return `<section class="card"><p><span class="spin"></span> Checking your team…</p></section>`;
  const gws = Array.from({ length: ctx.projTo - gw + 1 }, (_, i) => gw + i);
  const proj = long ? averageWeek(ctx.proj, gws) : ctx.proj;
  const ok = legal(ctx, t);
  const picked = ok ? t : { ...t, starters: r.lineup.starters, bench: r.lineup.bench };
  const captain = picked.starters.includes(t.captain) ? t.captain : r.lineup.captain;
  const vice = [...picked.starters].filter((id) => id !== captain).sort((a, b) => xp(proj, b, gw) - xp(proj, a, gw))[0];
  const of = (ids) => ids.map((id) => ctx.playersById.get(id));
  const now = lineupPoints(of(picked.starters), of(picked.bench), captain, vice, proj, gw); // counts automatic subs
  const share = Math.min(1, now / r.best);

  // Line-up changes that cost nothing.
  const up = r.lineup.starters.filter((id) => !picked.starters.includes(id));
  const down = picked.starters.filter((id) => !r.lineup.starters.includes(id)).sort((a, b) => xp(proj, a, gw) - xp(proj, b, gw));
  const free = [];
  const gain = r.lineup.xp - now;
  if (up.length && gain > 0.15) free.push(`Start <b>${up.map((id) => nm(ctx, id)).join(' and ')}</b> instead of <b>${down.map((id) => nm(ctx, id)).join(' and ')}</b>`);
  if (r.lineup.captain !== captain && xp(proj, r.lineup.captain, gw) - xp(proj, captain, gw) > 0.15) free.push(`Captain <b>${nm(ctx, r.lineup.captain)}</b>`);
  const pts = (x) => `${x.toFixed(1)}`;
  const swaps = r.swaps.map((s, i) => `<details class="more" ${i === r.swaps.length - 1 ? 'open' : ''}><summary>${s.moves.length === 1 ? 'Best single change' : `Best ${s.moves.length} changes`} <span class="muted">${pts(s.xp)} points</span> <span class="pos">+${pts(s.xp - r.lineup.xp)}</span></summary>
    ${s.moves.map((m) => moveRow(ctx, m, gw, long ? undefined : 1)).join('')}<p class="row"><button class="btn" data-apply="${i}">Try ${s.moves.length === 1 ? 'this change' : 'these changes'}</button></p></details>`).join('');
  const unsure = picked.starters.filter((id) => { const p = ctx.playersById.get(id); return p.status !== 'a' || (!p.willStart && (ctx.proj.get(id)?.mins?.pStart ?? 1) < ctx.W.rotationRiskBelow); });

  const told = [...t.starters, ...t.bench].filter((id) => ctx.playersById.get(id)?.willStart);

  const undo = t.before ? `<p class="note card">Changes made here: ${t.tried?.length ? t.tried.map((m) => `${nm(ctx, m.out)} → <b>${nm(ctx, m.in)}</b>`).join(', ') : 'line-up only'}. Make them in the FPL app too if you like them. <button class="link" data-act="undo">Undo all</button></p>` : '';

  return `${undo}<section class="card hero">
      <div class="score"><b class="${share >= 0.92 ? 'pos' : share >= 0.85 ? '' : 'neg'}">${pts(now)}</b><span>points expected${long ? ' a week' : ` in GW${gw}`}<small>Best you could afford: ${pts(r.best)}. Automatic subs are counted.</small></span></div>
      <div class="bar-bg big"><span style="width:${Math.round(share * 100)}%"></span></div>
      <p>${verdict(share)}</p>
      ${free.length ? `<div class="why"><b>Free to do now:</b> ${free.join('. ')}. That takes you to <b>${pts(r.lineup.xp)}</b>. <button class="link" data-apply="-1">Do it</button></div>` : ''}
      ${unsure.length ? `<div class="why"><b>Might not start</b>${unsure.map((id) => {
    const p = ctx.playersById.get(id); const pr = ctx.proj.get(id);
    return `<p><b>${nm(ctx, id)}</b>: ${p.status !== 'a' ? esc(p.news || 'doubtful') : `${Math.round((pr?.mins?.pStart ?? 0) * 100)}% chance of starting`}. Worth ${pts(pr?.ifStarts ?? 0)} points in GW${gw} with a start. <button class="link" data-starts="${id}">I think ${nm(ctx, id)} starts</button></p>`; }).join('')}
        <p class="muted small">If someone doesn't play at all, your first suitable sub comes on instead.</p></div>` : ''}
      ${told.length ? `<p class="muted small">Counting as certain starters, on your say: ${told.map((id) => `${nm(ctx, id)} <button class="link" data-unstart="${id}">Undo</button>`).join(', ')}</p>` : ''}
    </section>
    <section class="card"><h2>${isFh && !long ? 'Changes worth making' : 'Best transfers for this team'}</h2>
      ${swaps || '<p>No change would add enough to be worth it.</p>'}
      ${swaps ? `<p class="muted small">Based on about ${price(r.spare)} left to spend. The site estimates your money, so check the total in the FPL app.</p>` : ''}</section>
    <section class="card pitchcard"><div class="hero-head"><h2>${t.before ? 'With the changes' : ok ? 'As you picked it' : 'Best line-up from these 15'}</h2><b class="total">${pts(now)} pts</b></div>
      ${renderPitch({ ...ctx, proj: long ? ctx.proj : proj }, { starters: picked.starters, bench: picked.bench, captain, vice }, gw)}
      <div class="form-row"><label>Captain <select data-ck="captain">${[...picked.starters].sort((a, b) => xp(proj, b, gw) - xp(proj, a, gw)).map((id) => `<option value="${id}" ${id === captain ? 'selected' : ''}>${nm(ctx, id)} (${pts(xp(proj, id, gw) * 2)})</option>`).join('')}</select></label></div>
      ${isFh ? `<p class="row"><button class="btn" data-act="mine">This is my GW${gw} team</button></p><p class="muted small" style="margin-top:8px;margin-bottom:12px">Marks your Free Hit as played and shows this team on My team.</p>` : ''}
    </section>`;
}

/** Is this gameweek's plan a Free Hit? Then only this week matters. */
const currentFreeHit = (ctx) => loadSettings(ctx.projFrom).chip === 'freehit' || currentPlan(ctx).plan?.weeks[0].chip === 'freehit';

function render(ctx) {
  const gw = ctx.projFrom;
  const t = load(gw);
  const ids = [...t.starters, ...t.bench];
  const isFh = currentFreeHit(ctx);
  const long = state.long ?? !isFh;
  const squad = ids.map((id) => ctx.playersById.get(id)).filter(Boolean);
  const problem = squad.length ? teamProblem(squad) : null;
  const done = squad.length === 15 && !problem;
  if (done) start(ctx, t, long, () => window.dispatchEvent(new Event('fpl:rerender')));

  const byPos = Object.keys(SHAPE).map((pos) => squad.filter((p) => p.position === pos)
    .map((p) => `<span class="wish">${esc(p.web_name)} <small class="muted">${esc(ctx.teamsById.get(p.team)?.short_name)}</small> <button aria-label="Remove ${esc(p.web_name)}" data-drop="${p.id}">✕</button></span>`).join('')).join('');

  return `<section class="card">
      <h2>Check a team</h2>
      <p class="muted">Take a screenshot of <b>Pick Team</b> in the FPL app and choose it here. The picture is read on your device and isn't sent anywhere.</p>
      <p class="row"><label class="btn file">${state.busy ? `<span class="spin dark"></span> ${esc(state.busy)}` : squad.length ? 'Choose another screenshot' : 'Choose screenshot'}<input type="file" accept="image/*" data-ck="file" ${state.busy ? 'disabled' : ''}></label>
        ${squad.length ? '' : '<button class="link" data-act="site">or start from my current team</button>'}</p>
      ${state.wrong ? `<p class="warn-text" role="alert">${esc(state.wrong)}</p>` : ''}
      ${state.error ? `<p class="warn-text" role="alert">${esc(state.error)}</p>` : ''}
      ${squad.length ? `<details class="more" ${done ? '' : 'open'} style="margin-top:12px"><summary>Players (${squad.length} of 15)</summary>
        ${problem ? `<p class="warn-text">${esc(problem)}</p>` : ''}<div class="wishes">${byPos}</div>
        <div class="form-row"><label>Add a player <input list="check-players" data-ck="add" placeholder="Start typing a name"></label><button class="btn" data-act="add">Add</button></div>
        <button class="link" data-act="clear">Clear team</button>
        <datalist id="check-players">${ctx.bootstrap.players.filter((p) => p.can_select && !p.removed).map((p) => `<option value="${esc(choice(ctx, p))}"></option>`).join('')}</datalist></details>` : ''}
    </section>
    ${done ? `<div class="seg wide" role="group" aria-label="Judge it on"><button data-long="0" aria-pressed="${!long}">GW${gw} only</button><button data-long="1" aria-pressed="${long}">Next ${ctx.projTo - gw + 1} weeks</button></div>${state.error ? '' : resultCard(ctx, t, long, isFh)}` : ''}`;
}

function bind(root, ctx, rerender) {
  const gw = ctx.projFrom;
  const again = () => { const y = scrollY; rerender(); scrollTo(0, y); };
  const change = (fn) => { const t = load(gw); fn(t); save(t); Object.assign(state, { wrong: null, error: '' }); again(); };
  const refresh = () => window.dispatchEvent(new Event('fpl:rerender'));

  root.querySelector('[data-ck="file"]')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    Object.assign(state, { busy: 'Reading…', wrong: null, error: '' });
    again();
    try {
      const { readScreenshot } = await import('../ocr.js');
      const words = await readScreenshot(file);
      const r = matchTeam(words, { players: ctx.bootstrap.players, teams: ctx.bootstrap.teams, fixtures: ctx.fixtures, gw });
      if (r.found < 4) state.wrong = "Couldn't find a team in that picture. Use a full screenshot of Pick Team, showing the pitch and the bench.";
      else {
        save({ gw, starters: r.starters, bench: r.bench, captain: null });
        if (r.found < 15) state.wrong = `Found ${r.found} of 15 players. Add the missing ones below.`;
      }
    } catch (err) {
      console.error(err);
      state.wrong = "That picture couldn't be read. Try again, or add the players by name.";
    }
    state.busy = '';
    refresh();
  });
  root.querySelector('[data-act="site"]')?.addEventListener('click', () => change((t) => {
    const picks = [...mySquad(ctx).picks].sort((a, b) => a.position - b.position);
    t.starters = picks.slice(0, 11).map((p) => p.element); t.bench = picks.slice(11).map((p) => p.element); t.captain = null; delete t.before; delete t.tried;
  }));
  // "I think X starts": your team news beats the site's estimate.
  const news = (id, key) => {
    const o = loadOverrides(ctx.nextEvent.id);
    if (key) o.players[id] = key; else delete o.players[id];
    saveOverrides(o);
    ctx.recompute();
    again();
  };
  root.querySelectorAll('[data-starts]').forEach((b) => b.addEventListener('click', () => news(b.dataset.starts, 'starts')));
  root.querySelectorAll('[data-unstart]').forEach((b) => b.addEventListener('click', () => news(b.dataset.unstart, null)));
  // Make the suggested changes to the team on this page, then check it again.
  root.querySelectorAll('[data-apply]').forEach((b) => b.addEventListener('click', () => {
    const r = state.result;
    const moves = r.swaps[Number(b.dataset.apply)]?.moves ?? [];
    change((t) => {
      t.before ??= { starters: t.starters, bench: t.bench, captain: t.captain };
      t.tried = [...(t.tried || []), ...moves];
      const to = new Map(moves.map((m) => [m.out, m.in]));
      const ids = [...t.starters, ...t.bench].map((id) => to.get(id) ?? id);
      const proj = (state.long ?? !currentFreeHit(ctx)) ? averageWeek(ctx.proj, Array.from({ length: ctx.projTo - gw + 1 }, (_, i) => gw + i)) : ctx.proj;
      const best = lineupFor(ids.map((id) => ctx.playersById.get(id)), proj, gw, ctx.W);
      t.starters = best.starters; t.bench = best.bench; t.captain = best.captain;
    });
    scrollTo(0, 0);
  }));
  root.querySelector('[data-act="undo"]')?.addEventListener('click', () => change((t) => { Object.assign(t, t.before); delete t.before; delete t.tried; }));
  root.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => change((t) => {
    const id = Number(b.dataset.drop);
    t.starters = t.starters.filter((x) => x !== id); t.bench = t.bench.filter((x) => x !== id);
  })));
  root.querySelector('[data-act="add"]')?.addEventListener('click', () => {
    const text = root.querySelector('[data-ck="add"]').value;
    const p = ctx.bootstrap.players.find((x) => choice(ctx, x) === text);
    if (!p) { alert('Pick the player from the list as you type.'); return; }
    change((t) => {
      if ([...t.starters, ...t.bench].includes(p.id)) return;
      if (t.starters.length < 11) t.starters.push(p.id); else t.bench.push(p.id);
    });
  });
  root.querySelector('[data-act="clear"]')?.addEventListener('click', () => change((t) => { t.starters = []; t.bench = []; t.captain = null; delete t.before; delete t.tried; }));
  root.querySelectorAll('[data-long]').forEach((b) => b.addEventListener('click', () => { state.long = b.dataset.long === '1'; again(); }));
  root.querySelector('[data-ck="captain"]')?.addEventListener('change', (e) => change((t) => { t.captain = Number(e.target.value); }));
  root.querySelector('[data-act="mine"]')?.addEventListener('click', () => {
    const t = load(gw);
    const use = legal(ctx, t) ? t : { ...t, ...state.result.lineup };
    const captain = use.starters.includes(t.captain) ? t.captain : state.result.lineup.captain;
    const s = loadSettings(gw);
    s.chip = 'freehit';
    s.fh = { starters: use.starters, bench: use.bench, captain };
    saveSettings(s);
    location.hash = 'team';
  });
}

export const checkView = { render, bind };
