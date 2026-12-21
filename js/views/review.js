// Gameweek review on Home: "GW16 so far" while a gameweek is being played, then
// "GW16 review" with lessons once it's finished, plus a look back at recent weeks.

import { esc, timeAgo } from '../format.js';
import { reviewGameweek, gameweekLessons, applyAutoSubs, provisionalBonus } from '../model/review.js';

/** Helpers for one gameweek: points so far and each player's match state. */
export function gameweekFacts(ctx, gw) {
  const F = Object.fromEntries(ctx.recent.fields.map((f, i) => [f, i]));
  const pts = new Map();
  const mins = new Map();
  for (const [id, rows] of Object.entries(ctx.recent.players)) {
    for (const r of rows) {
      if (r[F.gw] !== gw) continue;
      pts.set(Number(id), (pts.get(Number(id)) || 0) + r[F.points]);
      mins.set(Number(id), (mins.get(Number(id)) || 0) + r[F.minutes]);
    }
  }
  const games = new Map(); // team -> fixtures this gameweek
  for (const f of ctx.fixtures.filter((x) => x.event === gw)) {
    for (const t of [f.team_h, f.team_a]) { if (!games.has(t)) games.set(t, []); games.get(t).push(f); }
  }
  const stateOf = (id) => {
    const fx = games.get(ctx.playersById.get(id)?.team) || [];
    if (!fx.length) return 'no match';
    if (fx.every((f) => f.finished)) return 'played';
    if (fx.some((f) => f.started && !f.finished)) return 'playing';
    return fx.some((f) => f.finished || f.started) ? 'playing' : 'to play';
  };
  // Bonus not yet confirmed by FPL: work it out from each match's BPS so far.
  const prov = new Map();
  for (const f of ctx.fixtures.filter((x) => x.event === gw && x.started)) {
    if ((games.get(f.team_h) || []).length > 1 || (games.get(f.team_a) || []).length > 1) continue; // double gameweeks: can't split by match
    const inMatch = [];
    let confirmed = false;
    for (const [id, rows] of Object.entries(ctx.recent.players)) {
      const p = ctx.playersById.get(Number(id));
      if (!p || (p.team !== f.team_h && p.team !== f.team_a)) continue;
      const r = rows.find((x) => x[F.gw] === gw);
      if (!r || !r[F.minutes]) continue;
      if (r[F.bonus] > 0) confirmed = true;
      inMatch.push({ id: Number(id), bps: r[F.bps] });
    }
    if (confirmed || !inMatch.length) continue;
    for (const [id, b] of provisionalBonus(inMatch)) prov.set(id, b);
  }
  const nextKick = (id) => (games.get(ctx.playersById.get(id)?.team) || []).filter((f) => !f.started).map((f) => f.kickoff_time).sort()[0];
  return { ptsOf: (id) => (pts.get(id) ?? 0) + (prov.get(id) ?? 0), provOf: (id) => prov.get(id) ?? 0, minsOf: (id) => mins.get(id) ?? 0, stateOf, nextKick };
}

function predictionsFor(ctx, gw) {
  const p = ctx.predictions;
  return p && p.season === ctx.season ? p.gws[gw] : null;
}

/** Review for one gameweek, or null if there isn't enough data. */
export function buildReview(ctx, gw, picksRec) {
  if (!ctx.recent?.gameweeks?.includes(gw) || !picksRec?.picks?.length) return null;
  const pred = predictionsFor(ctx, gw);
  const facts = gameweekFacts(ctx, gw);
  const xpOf = pred ? (id) => pred.xp[id] ?? 0 : (id) => ctx.proj.get(id)?.gws[gw]?.xp ?? 0;
  const r = reviewGameweek({
    picks: picksRec.picks, player: (id) => ctx.playersById.get(id), xpOf, ptsOf: facts.ptsOf, stateOf: facts.stateOf, minsOf: facts.minsOf,
    transfers: picksRec.transfers || [], hitCost: picksRec.hitCost || 0,
  });
  return { ...r, facts, xpOf, hasPred: !!pred, chip: picksRec.chip };
}

function currentPicks(ctx, gw) {
  const t = ctx.team;
  if (t?.picks_event === gw) {
    return { picks: t.picks, chip: t.active_chip, hitCost: t.entry_history?.event_transfers_cost || 0,
      transfers: (t.transfers || []).filter((x) => x.event === gw).map((x) => ({ in: x.element_in, out: x.element_out })) };
  }
  return ctx.myGws?.season === ctx.season ? ctx.myGws.gws[gw] : null;
}

/** Your mini-league rivals' points so far this gameweek (those whose teams are downloaded). */
function leagueLive(ctx, gw, facts, me, xpOf, finished) {
  const rv = ctx.rivals;
  if (!rv || rv.gw !== gw) return '';
  const score = (raw, hits) => {
    const picks = applyAutoSubs(raw, (id) => ctx.playersById.get(id), facts.minsOf, facts.stateOf).picks;
    let pts = 0; let proj = 0;
    for (const p of picks) {
      if (!p.multiplier) continue;
      pts += facts.ptsOf(p.element) * p.multiplier;
      if (facts.stateOf(p.element) === 'to play') proj += xpOf(p.element) * p.multiplier;
    }
    return { pts: pts - hits, likely: pts - hits + proj };
  };
  const key = finished ? 'pts' : 'likely';
  const mine = { pts: me.actual, likely: me.projected };
  const lines = rv.leagues.filter((l) => l.followed !== false).map((l) => {
    const rows = l.entries.filter((e) => !e.me && rv.managers[e.entry]?.picks?.length)
      .map((e) => ({ team: e.team, ...score(rv.managers[e.entry].picks, rv.managers[e.entry].event_transfers_cost || 0) }));
    if (!rows.length) return '';
    const better = rows.filter((r) => r[key] > mine[key]).length;
    const best = rows.reduce((b, r) => (r[key] > b[key] ? r : b));
    const avg = rows.reduce((a, r) => a + r[key], 0) / rows.length;
    const place = better === 0 ? '<b>top</b>' : `<b>${better + 1}${['st', 'nd', 'rd'][better] || 'th'}</b>`;
    return `<li><b>${esc(l.name.trim())}</b>: ${finished ? `you were ${place}` : `you're on course for ${place}`} of ${rows.length + 1} this week
      (${finished ? '' : '~'}${mine[key].toFixed(0)}; best ${esc(best.team)} ${finished ? '' : '~'}${best[key].toFixed(0)}, average ${avg.toFixed(0)}).</li>`;
  }).join('');
  return lines ? `<p class="small"><b>This week in your mini-leagues</b> ${finished ? '' : '(points so far plus what players still to play are expected to add) '}<span class="muted">rivals whose teams the site downloads</span>:</p><ul class="small">${lines}</ul>` : '';
}

export function reviewCard(ctx) {
  const ev = ctx.currentEvent;
  if (!ev || !ctx.recent) return '';
  const gw = ev.id;
  const r = buildReview(ctx, gw, currentPicks(ctx, gw));
  if (!r) return '';
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const team = currentPicks(ctx, gw);
  const finished = ev.finished;
  const stateIcon = { played: '✅', playing: '🔴', 'to play': '⏳', 'no match': '–' };
  const kick = (id) => { const k = r.facts.nextKick(id); return k ? new Date(k).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''; };
  const rows = r.picks.map((p) => {
    const st = r.facts.stateOf(p.element);
    const pts = r.facts.ptsOf(p.element);
    const xp = r.hasPred ? (ctx.predictions.gws[gw].xp[p.element] ?? 0) : (ctx.proj.get(p.element)?.gws[gw]?.xp ?? 0);
    const benched = p.multiplier === 0;
    const zeroMins = st === 'played' && r.facts.minsOf(p.element) === 0 && !benched;
    const subIn = r.autoSubs.some((x) => x.in === p.element);
    const subOut = r.autoSubs.some((x) => x.out === p.element);
    const prov = r.facts.provOf(p.element);
    return `${p.position === 12 ? '<tr><td colspan="4" class="muted small">Bench</td></tr>' : ''}<tr class="${benched ? 'muted' : ''}">
      <td>${stateIcon[st]} <button class="link plink" data-player="${p.element}">${name(p.element)}</button>${p.is_captain ? ' <span class="role">C</span>' : ''}${subIn ? ' <span class="badge ok" title="Comes on as an automatic substitute">↑ sub on</span>' : subOut ? ' <span class="badge warn" title="Didn\'t play: replaced automatically">↓ subbed off</span>' : zeroMins ? ' <span class="badge warn" title="Didn\'t play, and no bench player can come on yet">0 mins</span>' : ''}</td>
      <td class="muted small">${st === 'to play' ? esc(kick(p.element)) : st}</td>
      <td class="num">${xp.toFixed(1)}</td>
      <td class="num"><b>${st === 'to play' ? '–' : pts * (p.multiplier || 1)}</b>${prov ? `<span class="muted small" title="Includes provisional bonus not yet confirmed by FPL"> (+${prov}*)</span>` : ''}</td></tr>`;
  }).join('');

  const lessons = gameweekLessons(r, (id) => ctx.playersById.get(id)?.web_name ?? '?', { finished });
  const tone = { good: '✅', bad: '⚠️', neutral: '💡' };
  const avg = ev.average_entry_score;
  let headline;
  if (!finished && r.waitingCount >= 4) {
    headline = `<p><b>Don't judge it yet:</b> ${r.waitingCount} of your 11 starters${r.captain && r.facts.stateOf(r.captain.id) !== 'played' ? ', including your captain,' : ''} haven't finished playing.
      They're expected to add about <b>${r.remaining.toFixed(0)}</b> more points, which would take you to around <b>${r.projected.toFixed(0)}</b>.</p>`;
  } else if (!finished) {
    headline = `<p>Expected to finish around <b>${r.projected.toFixed(0)}</b> with ${r.waitingCount} still to play.</p>`;
  } else {
    headline = `<p>You scored <b>${r.actual}</b>${avg ? ` against an average of ${avg}` : ''}. Before the deadline your team was expected to score about ${r.expected.toFixed(0)}${r.hasPred ? '' : ' (estimated afterwards, as no saved prediction)'}.</p>`;
  }

  return `<section class="card review">
    <h2>GW${gw} ${finished ? 'review' : 'so far'}</h2>
    <div class="stats-grid">
      <div><span>${finished ? 'Your points' : 'Points so far'}</span><b>${r.actual}</b></div>
      ${avg ? `<div><span>Average${finished ? '' : ' so far'}</span><b>${avg}</b></div>` : ''}
      ${finished ? `<div><span>Expected</span><b>${r.expected.toFixed(0)}</b></div>` : `<div><span>Likely final</span><b>~${r.projected.toFixed(0)}</b></div>`}
    </div>
    ${headline}
    ${ctx.team?.entry_history?.event === gw && !r.autoSubs.length && Math.abs(ctx.team.entry_history.points - (r.actual + r.hitCost)) >= 1 && !team.picks.some((p) => r.facts.provOf(p.element))
      ? `<p class="muted small">FPL's own figure for you at the last update was ${ctx.team.entry_history.points}${r.hitCost ? ' before hits' : ''}; small differences come from FPL updating player scores and your total at slightly different times.</p>` : ''}
    ${lessons.length ? `<h3>${finished ? 'Lessons' : 'So far'}</h3><ul class="lessons">${lessons.map((l) => `<li class="${l.tone}">${tone[l.tone]} ${esc(l.text)}</li>`).join('')}</ul>` : ''}
    ${leagueLive(ctx, gw, r.facts, r, r.xpOf, finished)}
    <details ${finished ? '' : 'open'}><summary class="small">Your players: expected v actual</summary>
      <div class="grid-wrap"><table class="mini wide"><thead><tr><th>Player</th><th></th><th class="num">Expected</th><th class="num">Points</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small">✅ played · 🔴 playing · ⏳ to play. "Expected" is what the site predicted before the deadline. Captain's points shown doubled.
        ${r.hitCost ? `Includes −${r.hitCost} for hits. ` : ''}From the data update ${esc(timeAgo(ctx.meta.updatedAt))}: updates come every few hours, not minute by minute. * = provisional bonus worked out from the match's BPS, before FPL confirms it. Automatic substitutions are shown as they stand.</p>
    </details>
  </section>`;
}

/** A look back at recent gameweeks you have records for. */
export function recentWeeksCard(ctx) {
  const rec = ctx.myGws?.season === ctx.season ? ctx.myGws.gws : null;
  if (!rec) return '';
  const done = new Set(ctx.bootstrap.events.filter((e) => e.finished).map((e) => e.id));
  const gws = Object.keys(rec).map(Number).filter((g) => done.has(g) && predictionsFor(ctx, g)).sort((a, b) => b - a);
  const rows = gws.map((g) => ({ g, r: buildReview(ctx, g, rec[g]) })).filter((x) => x.r);
  if (rows.length < 2) return '';
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const sign = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(0)}`;
  const luck = rows.reduce((a, x) => a + (x.r.actualBeforeHits - x.r.expected), 0);
  const lineup = rows.reduce((a, x) => a - x.r.site.diff, 0);
  return `<section class="card">
    <h2>Recent weeks</h2>
    <div class="grid-wrap"><table class="mini wide">
      <thead><tr><th>GW</th><th class="num">Points</th><th class="num">Expected</th><th class="num" title="Your lineup and captain against the site's, in points">Your picks v site</th><th>Captain</th><th class="num">Bench</th></tr></thead>
      <tbody>${rows.map(({ g, r }) => `<tr><td>${g}</td><td class="num"><b>${r.actual}</b></td><td class="num">${r.expected.toFixed(0)}</td>
        <td class="num ${-r.site.diff >= 0 ? 'up' : 'down'}">${sign(-r.site.diff)}</td><td>${name(r.captain?.id)} ${r.captain?.pts ?? ''}</td><td class="num">${r.bench.points}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="small">Over these ${rows.length} weeks: luck ${sign(luck)} points (players scoring above or below expectations), your own lineup and captain choices ${sign(lineup)} against the site's.</p>
    <p class="muted small">Luck evens out over a season; lineup choices are the part you control.</p>
  </section>`;
}
