// The "Lineup" tab: recommended starting XI, bench order, captain and vice-captain.

import { esc } from '../format.js';
import { pickLineup, pickCaptains } from '../model/lineup.js';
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

export const lineupView = { render: renderLineup, bind: (root, ctx, rerender) => bindModeControl(root, rerender) };
