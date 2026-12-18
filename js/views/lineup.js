// The "Lineup" tab: recommended starting XI, bench order, captain and vice-captain.

import { esc } from '../format.js';
import { pickLineup, pickCaptains, swapLineup } from '../model/lineup.js';
import { recentRows } from './profile.js';
import { nextFixtureText } from './pitch.js';
import { explainPlayer, sumParts, PART_LABELS } from '../model/explain.js';
import { mySquad } from '../settings.js';
import { renderPitch } from './pitch.js';
import { decisionProjections, modeControl, bindModeControl, modeNote } from '../prefs.js';

/** Chance he plays at all in the gameweek (any of his matches). */
function gwPlayChance(g) {
  if (!g || !g.fixtures.length) return 0;
  return 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1);
}

export function squadForGw(ctx, picks, gw) {
  return picks.map((pk) => {
    const p = ctx.playersById.get(pk.element);
    const g = ctx.proj.get(p.id)?.gws[gw];
    return { id: p.id, position: p.position, team: p.team, xp: g?.xp ?? 0, pPlay: gwPlayChance(g) };
  });
}

export function namesFor(ctx) {
  return {
    team: (id) => ctx.teamsById.get(id)?.short_name || '?',
    teamName: (id) => ctx.teamsById.get(id)?.name || '?',
  };
}

function breakdown(proj, gw) {
  const parts = sumParts(proj.gws[gw]?.fixtures || []);
  const rows = Object.entries(parts)
    .filter(([, v]) => Math.abs(v) >= 0.005)
    .map(([k, v]) => `<tr><td>${PART_LABELS[k]}</td><td class="num">${v >= 0 ? '' : '−'}${Math.abs(v).toFixed(2)}</td></tr>`)
    .join('');
  const m = proj.mins;
  return `<table class="breakdown">${rows}</table>
    <p class="muted small">Starts ${Math.round(m.pStart * 100)}% of matches when fit, about ${Math.round(m.minsPerStart)} mins a start.
    Per 90 mins: ${proj.rates.xg.toFixed(2)} xG, ${proj.rates.xa.toFixed(2)} xA.</p>`;
}

function playerRow(ctx, item, gw, tag = '') {
  const p = ctx.playersById.get(item.id);
  const proj = ctx.proj.get(item.id);
  const ex = explainPlayer(p, proj, gw, namesFor(ctx), ctx.W);
  const risks = ex.risks.map((r) => `<li class="risk">⚠️ ${esc(r)}</li>`).join('');
  const reasons = ex.reasons.map((r) => `<li>${esc(r)}</li>`).join('');
  return `
    <details class="lu-row ${ex.risks.length ? 'flagged' : ''}">
      <summary>
        <span class="pos pos-${p.position}">${p.position}</span>
        <strong>${esc(p.web_name)}</strong>${tag}
        <span class="muted">${esc(ex.fixtureText)}</span>
        <span class="xp">${item.xp.toFixed(1)}</span>
      </summary>
      <ul class="reasons">${reasons}${risks}</ul>
      ${breakdown(proj, gw)}
    </details>`;
}

function changesFromCurrent(ctx, rec, caps) {
  const picks = ctx.team.picks;
  const nowStarting = new Set(picks.filter((pk) => pk.position <= 11).map((pk) => pk.element));
  const recStarting = new Set(rec.starters.map((p) => p.id));
  const name = (id) => esc(ctx.playersById.get(id)?.web_name);
  const out = [];
  const benchIn = [...recStarting].filter((id) => !nowStarting.has(id));
  const benchOut = [...nowStarting].filter((id) => !recStarting.has(id));
  benchIn.forEach((id, i) => out.push(`Start <b>${name(id)}</b>${benchOut[i] ? ` instead of <b>${name(benchOut[i])}</b>` : ''}`));
  const nowCap = picks.find((pk) => pk.is_captain)?.element;
  const nowVice = picks.find((pk) => pk.is_vice_captain)?.element;
  if (nowCap !== caps.captain.id) out.push(`Make <b>${name(caps.captain.id)}</b> captain (currently ${name(nowCap)})`);
  if (nowVice !== caps.vice.id) out.push(`Make <b>${name(caps.vice.id)}</b> vice-captain (currently ${name(nowVice)})`);
  const recBench = rec.bench.slice(1).map((p) => p.id);
  const nowBench = picks.filter((pk) => pk.position > 12).sort((a, b) => a.position - b.position).map((pk) => pk.element);
  if (recBench.join() !== nowBench.join()) out.push(`Bench order: ${recBench.map(name).join(', ')}`);
  return out;
}

// "Try a change": your own idea for the lineup, checked against the site's.
const tryState = { inId: null, outId: null, capId: null };

function tryCard(ctx, rec, caps, gw) {
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const benchOut = rec.bench;
  if (!benchOut.some((p) => p.id === tryState.inId)) tryState.inId = benchOut.find((p) => p.position !== 'GKP')?.id ?? null;
  if (!rec.starters.some((p) => p.id === tryState.outId)) tryState.outId = rec.starters.slice().sort((a, b) => a.xp - b.xp).find((p) => p.position !== 'GKP')?.id ?? null;
  const sw = swapLineup(rec, tryState.inId, tryState.outId);
  const starters = sw.ok ? sw.starters : rec.starters;
  if (!starters.some((p) => p.id === tryState.capId)) tryState.capId = caps.captain.id;
  const cap = starters.find((p) => p.id === tryState.capId);
  const recTotal = rec.total + caps.captain.xp;
  const myTotal = sw.ok ? sw.total + (cap?.xp ?? 0) : null;
  const diff = myTotal != null ? myTotal - recTotal : 0;

  const opt = (list, sel) => list.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${name(p.id)} (${p.position}, ${p.xp.toFixed(1)})</option>`).join('');
  let verdict = '';
  if (!sw.ok) verdict = `<p class="risk small">${esc(sw.reason)}</p>`;
  else if (Math.abs(diff) < 0.05) verdict = `<p class="ok-text"><b>Same as the site's pick.</b></p>`;
  else if (diff > 0) verdict = `<p class="ok-text"><b>Your lineup is expected to score ${diff.toFixed(1)} more.</b> Go for it.</p>`;
  else if (diff > -0.4) verdict = `<p><b>Coin flip:</b> only ${(-diff).toFixed(1)} points less than the site's pick, which is well within the week-to-week luck. Go with your gut.</p>`;
  else if (diff > -1) verdict = `<p class="warn-text"><b>Small downgrade:</b> ${(-diff).toFixed(1)} points less than the site's pick. Fine if you have a reason the numbers can't see (team news, a hunch about the match).</p>`;
  else verdict = `<p class="risk"><b>The site wouldn't:</b> ${(-diff).toFixed(1)} points less than its pick.</p>`;

  // Side by side: the two players being swapped.
  let table = '';
  if (sw.ok) {
    const a = ctx.playersById.get(tryState.inId);
    const b = ctx.playersById.get(tryState.outId);
    const row = (label, f, better = 'high') => {
      const va = f(a); const vb = f(b);
      const best = typeof va.v === 'number' && typeof vb.v === 'number' && va.v !== vb.v ? ((better === 'high') === (va.v > vb.v) ? 0 : 1) : -1;
      return `<tr><th>${label}</th><td class="num ${best === 0 ? 'best' : ''}">${va.t}</td><td class="num ${best === 1 ? 'best' : ''}">${vb.t}</td></tr>`;
    };
    const pr = (p) => ctx.proj.get(p.id);
    const xpN = (p, n) => { let t = 0; for (let g = gw; g < gw + n && g <= ctx.projTo; g++) t += pr(p)?.gws[g]?.xp ?? 0; return t; };
    const last = (p) => recentRows(ctx.recent, p.id);
    table = `<div class="grid-wrap"><table class="mini wide compare">
      <thead><tr><th></th><th>${name(a.id)} <span class="muted small">(in)</span></th><th>${name(b.id)} <span class="muted small">(out)</span></th></tr></thead>
      <tbody>
        ${row(`xP GW${gw}`, (p) => ({ v: pr(p)?.gws[gw]?.xp ?? 0, t: `<b>${(pr(p)?.gws[gw]?.xp ?? 0).toFixed(1)}</b>` }))}
        ${row('Match', (p) => ({ t: esc(nextFixtureText(ctx, p.id, gw)) }))}
        ${row('xP next 3 GWs', (p) => ({ v: xpN(p, 3), t: xpN(p, 3).toFixed(1) }))}
        ${row('Form (FPL)', (p) => ({ v: Number(p.form) || 0, t: p.form ?? '–' }))}
        ${row(`Points, last ${last(a).length || 6} GWs`, (p) => { const r = last(p); return { v: r.reduce((x, y) => x + y.points, 0), t: r.map((y) => y.points).join(' ') || '–' }; })}
        ${row('Bonus in those', (p) => { const v = last(p).reduce((x, y) => x + (y.bonus || 0), 0); return { v, t: v }; })}
        ${row('xG per 90', (p) => ({ v: pr(p)?.rates.xg ?? 0, t: (pr(p)?.rates.xg ?? 0).toFixed(2) }))}
        ${row('xA per 90', (p) => ({ v: pr(p)?.rates.xa ?? 0, t: (pr(p)?.rates.xa ?? 0).toFixed(2) }))}
        ${row('Starts when fit', (p) => ({ v: pr(p)?.mins.pStart ?? 0, t: `${Math.round((pr(p)?.mins.pStart ?? 0) * 100)}%` }))}
      </tbody></table></div>`;
  }

  return `<section class="card try">
    <h2>Try a change</h2>
    <p class="muted small">Think someone on the bench should start, or fancy a different captain? Try it here and see what the site thinks. Nothing changes in your real team.</p>
    <div class="form-grid">
      <label>Start <select data-try="in">${opt(benchOut, tryState.inId)}</select></label>
      <label>instead of <select data-try="out">${opt(rec.starters, tryState.outId)}</select></label>
      <label>Captain <select data-try="cap">${opt(starters, tryState.capId)}</select></label>
    </div>
    ${sw.ok ? `<div class="stats-grid">
      <div><span>Your lineup</span><b>${myTotal.toFixed(1)}</b></div>
      <div><span>Site's pick</span><b>${recTotal.toFixed(1)}</b></div>
      <div><span>Formation</span><b>${sw.formation}</b></div>
    </div>` : ''}
    ${verdict}
    ${table}
    <details class="small"><summary>Why doesn't the site just follow form?</summary>
      <p>FPL's "form" is average points over the last 30 days. It includes bonus points and lucky goals, which don't repeat reliably.
      The site's points model leans on the chances a player gets and creates (xG and xA), how often he starts, and how strong both teams are,
      because those predict future points better. Form still counts, but as one part. Home advantage is included too: it adds a little to attacking returns and clean sheets.</p>
    </details>
  </section>`;
}

function renderLineup(ctx) {
  if (!ctx.team) return `<section class="card"><p>Add your team ID first (see the Squad tab).</p></section>`;
  const gw = ctx.nextEvent?.id;
  if (!gw) return `<section class="card"><p>The season has finished.</p></section>`;

  const my = mySquad(ctx); // includes any transfers you've told the site you've made
  const squad = squadForGw(ctx, my.picks, gw);
  const rec = pickLineup(squad);
  // In league mode the captain choice leans towards (leading) or away from
  // (chasing) the players your rivals captain. Shown xP stays the plain prediction.
  const { situation } = decisionProjections(ctx);
  const capPool = situation ? rec.starters.map((p) => ({ ...p, xp: p.xp * situation.captainFactor(p.id), plainXp: p.xp })) : rec.starters;
  const capsRaw = pickCaptains(capPool, ctx.W.captainRiskAversion);
  // Show plain numbers; the league tilt only affects the order.
  const plain = (c) => (c.plainXp != null && c.xp ? { ...c, xp: c.plainXp, captainScore: c.captainScore * (c.plainXp / c.xp) } : c);
  const caps = { captain: plain(capsRaw.captain), vice: plain(capsRaw.vice), ranked: capsRaw.ranked.map(plain) };
  const capTotal = rec.total + caps.captain.xp; // captain's points count twice
  const changes = changesFromCurrent(ctx, rec, caps);

  const capName = (c) => esc(ctx.playersById.get(c.id).web_name);
  const capOptions = caps.ranked.slice(0, 5)
    .map((c, i) => `<tr><td>${i + 1}</td><td>${capName(c)}</td><td class="num">${c.xp.toFixed(1)}</td><td class="num">${Math.round(c.pPlay * 100)}%</td><td class="num">${c.captainScore.toFixed(1)}</td></tr>`)
    .join('');
  const tag = (id) => (id === caps.captain.id ? ' <span class="role">C</span>' : id === caps.vice.id ? ' <span class="role vice">V</span>' : '');

  return `
    <section class="card">
      <h2>GW${gw} recommended lineup</h2>
      ${modeControl(ctx)}
      ${modeNote(ctx)}
      <div class="stats-grid">
        <div><span>Projected points</span><b>${capTotal.toFixed(1)}</b></div>
        <div><span>Formation</span><b>${rec.formation}</b></div>
        <div><span>Captain</span><b>${capName(caps.captain)}</b></div>
      </div>
      ${renderPitch(ctx, { starters: rec.starters, bench: rec.bench, captainId: caps.captain.id, viceId: caps.vice.id, gw,
        marks: new Map(my.made.map((m) => [m.in, { type: 'new', label: 'NEW', title: 'You bought him this week' }])) })}
      <p class="muted small">Based on your GW${ctx.team.picks_event} squad${my.made.length ? ` plus the ${my.made.length} transfer${my.made.length > 1 ? 's' : ''} you've entered on the Transfers tab` : ''}. Tap a player to see how their points are worked out.</p>
    </section>

    ${tryCard(ctx, rec, caps, gw)}

    <section class="card">
      <h2>What to change in the FPL app</h2>
      ${changes.length
        ? `<ol class="todo">${changes.map((c) => `<li>${c}</li>`).join('')}</ol>`
        : '<p>Your current lineup already matches the recommendation. 👍</p>'}
      <p class="muted small">Compared with your GW${ctx.team.picks_event} lineup. If you've already changed it in the app, check it against the list below.</p>
    </section>

    <section class="card">
      <h2>Captain</h2>
      <p><b>${capName(caps.captain)}</b> (${caps.captain.xp.toFixed(1)} pts, so ${(caps.captain.xp * 2).toFixed(1)} as captain).
      Vice-captain: <b>${capName(caps.vice)}</b>.</p>
      <table class="mini">
        <thead><tr><th>#</th><th>Player</th><th class="num">xP</th><th class="num">Plays</th><th class="num">Score</th></tr></thead>
        <tbody>${capOptions}</tbody>
      </table>
      <p class="muted small">Score = expected points adjusted for the chance he plays, so a doubtful player drops down the list.</p>
    </section>

    <section class="card">
      <h2>Starting XI <span class="muted small">expected points</span></h2>
      ${rec.starters.map((p) => playerRow(ctx, p, gw, tag(p.id))).join('')}
      <h2 class="bench-title">Bench (in order)</h2>
      ${rec.bench.map((p, i) => playerRow(ctx, p, gw, ` <span class="muted small">${i === 0 ? 'GK' : i}</span>`)).join('')}
    </section>`;
}

function bindLineup(root, ctx, rerender) {
  bindModeControl(root, rerender);
  root.querySelectorAll('[data-try]').forEach((el) => el.addEventListener('change', () => {
    tryState[{ in: 'inId', out: 'outId', cap: 'capId' }[el.dataset.try]] = Number(el.value);
    const y = window.scrollY;
    rerender();
    window.scrollTo(0, y);
  }));
}

export const lineupView = { render: renderLineup, bind: bindLineup };
