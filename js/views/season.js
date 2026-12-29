// What the site shows when there's no live squad to advise on: the summer break,
// a team ID that needs updating, or a new team that hasn't played yet.

import { esc, price, ordinal } from '../format.js';
import { bestSquad } from '../model/optimise.js';
import { pickLineup, pickCaptains } from '../model/lineup.js';
import { teamState } from '../model/season.js';

const NEXT_SEASON_STEPS = `
  <ol class="plain">
    <li>When the new FPL game opens (usually July), sign in on the FPL website or app and
      <b>register your team</b>. You don't need to pick a squad yet: this site will suggest one.</li>
    <li>Find your <b>new team ID</b> (it changes every season): open <i>Points</i> on the FPL website
      and copy the number after <code>/entry/</code> in the address.</li>
    <li>On GitHub, edit <code>config/team.json</code>: put the new number in <code>teamId</code> and the
      new season in <code>season</code> (for example <code>"2027/28"</code>).</li>
    <li>Check your mini-leagues still have the same numbers (open each league on the FPL website and
      look at its address). Update <code>leagueIds</code> if any have changed.</li>
    <li>Read the FPL rules page for changes. Chips, prices and points per action are read from the game
      automatically; anything else (such as defensive contribution targets or the hit cost) is in
      <code>config/weights.js</code>.</li>
  </ol>`;

/** The summer break: last season's summary and how to get ready for the next one. */
export function seasonOverView(ctx) {
  const t = ctx.team;
  const leagues = (ctx.rivals?.leagues || []).map((l) => {
    const me = l.entries.find((e) => e.me);
    return me ? `<li>${esc(l.name.trim())}: finished <b>${me.rank}${suffix(me.rank)}</b> of ${l.size ?? l.entries.length}</li>` : '';
  }).join('');
  return `
    <section class="card">
      <h2>Season ${esc(ctx.season || '')} is over</h2>
      ${t ? `<div class="stats-grid">
        <div><span>Total points</span><b>${ordinal(t.summary_overall_points)}</b></div>
        <div><span>Overall rank</span><b>${ordinal(t.summary_overall_rank)}</b></div>
      </div>` : ''}
      ${leagues ? `<ul>${leagues}</ul>` : ''}
      <p>The site will keep checking for the new season. A snapshot of this season's numbers is saved
        automatically, so predictions in the first few weeks of next season start from real data.</p>
    </section>
    <section class="card"><h2>Getting ready for next season</h2>${NEXT_SEASON_STEPS}</section>`;
}

const suffix = (n) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** Explains why there's no squad, and what to do. */
export function teamNotice(ctx) {
  const state = teamState(ctx.meta, ctx.team);
  const msg = {
    'no-id': `<p>No team ID yet. Add yours to <code>config/team.json</code> (the README explains how).</p>`,
    'wrong-season': `<p><b>New season:</b> your team ID in <code>config/team.json</code> is from last season, and IDs change every year.
      Update it to get advice for your team.</p>${NEXT_SEASON_STEPS}`,
    'not-found': `<p>The FPL site doesn't recognise team ID <b>${esc(ctx.meta.teamId)}</b>. Check <code>teamId</code> in <code>config/team.json</code>.</p>`,
    'no-squad': `<p>Your team is set up, but its squad isn't public until your first deadline has passed.
      Until then, here's a suggested starting squad. After the deadline, the other pages fill in automatically.</p>`,
  }[state];
  return msg ? `<section class="card notice"><h2>${state === 'no-squad' ? 'Before your first deadline' : 'Your team'}</h2>${msg}</section>` : '';
}

/**
 * The best squad of 15 for a fresh £100m, judged over the next few gameweeks.
 * Used before your first deadline (GW1, or whenever you join).
 */
export function suggestStartingSquad(ctx) {
  const gws = [];
  for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
  const value = (p) => gws.reduce((a, g, i) => a + (ctx.proj.get(p.id)?.gws[g]?.xp ?? 0) * ctx.W.futureDiscount ** i, 0);
  const pool = ctx.bootstrap.players.filter((p) => p.can_select && !p.removed && p.status !== 'u');
  const budget = ctx.bootstrap.rules.total_spend || 1000;
  return { gws, budget, squad: bestSquad(pool, value, budget, { teamLimit: ctx.bootstrap.rules.team_limit, benchWeight: ctx.W.benchWeight }) };
}

export function squadBuilderView(ctx) {
  if (!ctx.nextEvent) return '';
  const { gws, budget, squad } = suggestStartingSquad(ctx);
  const gw = gws[0];
  const xpNext = (p) => ctx.proj.get(p.id)?.gws[gw]?.xp ?? 0;
  const all = [...squad.xi, ...squad.bench].map((p) => ({ id: p.id, position: p.position, team: p.team, xp: xpNext(p), pPlay: 1 }));
  const rec = pickLineup(all);
  const caps = pickCaptains(rec.starters, ctx.W.captainRiskAversion);
  const row = (item, i) => {
    const p = ctx.playersById.get(item.id);
    const tag = item.id === caps.captain.id ? ' <span class="role">C</span>' : item.id === caps.vice.id ? ' <span class="role vice">V</span>' : '';
    const total = gws.reduce((a, g) => a + (ctx.proj.get(p.id)?.gws[g]?.xp ?? 0), 0);
    return `<tr><td><span class="pos pos-${p.position}">${p.position}</span> ${esc(p.web_name)}${tag} <span class="muted">${esc(ctx.teamsById.get(p.team)?.short_name)}</span></td>
      <td class="num">${price(p.now_cost)}</td><td class="num">${item.xp.toFixed(1)}</td><td class="num">${total.toFixed(1)}</td></tr>`;
  };
  const earlyNote = ctx.model.last
    ? `Early-season predictions lean on last season's numbers (${esc(ctx.model.last.season)}) until there are enough new matches.`
    : `It's early, so predictions are rough: they're based on few (or no) matches this season.`;
  return `
    <section class="card">
      <h2>Suggested squad for GW${gw}</h2>
      <div class="stats-grid">
        <div><span>Cost</span><b>${price(squad.cost)}</b></div>
        <div><span>Left in bank</span><b>${price(budget - squad.cost)}</b></div>
        <div><span>Formation</span><b>${esc(squad.formation)}</b></div>
      </div>
      <div class="scroll"><table class="table">
        <thead><tr><th>Player</th><th class="num">Price</th><th class="num">GW${gw}</th><th class="num">GW${gws[0]}–${gws[gws.length - 1]}</th></tr></thead>
        <tbody>${rec.starters.map(row).join('')}<tr><td colspan="4" class="muted small">Bench (in order)</td></tr>${rec.bench.map(row).join('')}</tbody>
      </table></div>
      <p class="muted small">Picked to score the most over GW${gws[0]}–${gws[gws.length - 1]}, with later weeks counting a bit less,
        keeping to ${ctx.bootstrap.rules.team_limit} players per club and ${price(budget)}. ${earlyNote}
        Use it as a starting point: check team news and pre-season injuries before you save your team.</p>
    </section>`;
}
