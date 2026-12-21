// The "Rivals" tab: your mini-leagues, who's close, and what they own.

import { esc } from '../format.js';
import { analyseLeague, headToHead, rivalMoves } from '../model/rivals.js';
import { CHIP_LABELS } from '../model/chips.js';
import { mySquad } from '../settings.js';
import { leagueAwards } from '../model/awards.js';

const state = { league: null, rival: null };
const CHIP_SHORT = { wildcard: 'WC', freehit: 'FH', bboost: 'BB', '3xc': 'TC' };

const pct = (x) => `${Math.round(x * 100)}%`;
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
function render(ctx) {
  const rv = ctx.rivals;
  if (!ctx.team) return `<section class="card"><p>Add your team ID first (see the Squad tab).</p></section>`;
  if (!rv || !rv.leagues.length) {
    return `<section class="card"><h2>Rivals</h2><p>No mini-league data yet. It downloads with the next data update.</p></section>`;
  }
  const league = rv.leagues.find((l) => l.id === state.league) || rv.leagues[0];
  state.league = league.id;
  const gw = ctx.projFrom;
  const my = mySquad(ctx);
  const a = analyseLeague({
    league, managers: rv.managers, myIds: my.picks.map((p) => p.element),
    playersById: ctx.playersById, proj: ctx.proj, gw, chips: ctx.bootstrap.chips, W: ctx.W,
  });
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const team = (id) => esc(ctx.teamsById.get(ctx.playersById.get(id)?.team)?.short_name ?? '');

  const options = rv.leagues
    .map((l) => {
      const me = l.entries.find((e) => e.me);
      return `<option value="${l.id}" ${l.id === league.id ? 'selected' : ''}>${esc(l.name.trim())} (${me ? `${me.rank}${ord(me.rank)} of ${l.size}` : l.size})</option>`;
    })
    .join('');

  // Headline: where you stand.
  const leader = a.rows[0];
  const next = a.rows.find((r) => a.me && r.rank === a.me.rank - 1);
  const behind = a.rows.find((r) => a.me && r.rank === a.me.rank + 1);
  let headline;
  if (a.me?.rank === 1) {
    headline = `You're <b>top</b>, ${behind ? `${a.me.total - behind.total} pts ahead of ${esc(behind.team)}` : ''}. Protect the lead: owning the players most rivals have stops them gaining on you.`;
  } else if (a.me) {
    headline = `You're <b>${a.me.rank}${ord(a.me.rank)}</b>, ${leader.total - a.me.total} pts behind ${esc(leader.team)}${next && next !== leader ? ` and ${next.total - a.me.total} behind ${esc(next.team)}` : ''}. To catch up you need players they <i>don't</i> have (differentials) to score.`;
  }

  const rows = a.rows.map((r) => {
    const move = r.last_rank && r.last_rank !== r.rank ? (r.rank < r.last_rank ? '<span class="up">▲</span>' : '<span class="down">▼</span>') : '';
    const chips = (r.chipsLeft || []).map((c) => `<span class="chiptag" title="${CHIP_LABELS[c]} still to play">${CHIP_SHORT[c] || c}</span>`).join('');
    return `<tr class="${r.me ? 'me' : ''}">
      <td>${r.rank}${move}</td>
      <td>${esc(r.team)}${!r.me && r.followed ? `<div class="muted small">C: ${name(r.captain)} ${chips}</div>` : ''}</td>
      <td class="num">${r.event_total}</td>
      <td class="num">${r.total}</td>
      <td class="num">${r.me ? '' : signed(r.gap)}</td>
      <td class="num">${r.projected != null ? r.projected.toFixed(0) : '–'}</td>
    </tr>`;
  }).join('');

  const threatRows = a.threats.length
    ? a.threats.map((t) => `<tr><td>${name(t.id)} <span class="muted">${team(t.id)}</span></td><td class="num">${t.owners}/${a.followedCount}</td><td class="num">${pct(t.eo)}</td><td class="num">${t.xp.toFixed(1)}</td></tr>`).join('')
    : '<tr><td colspan="4" class="muted">None. You own every popular player.</td></tr>';
  const diffs = a.differentials.filter((d) => d.xp > 0.5).slice(0, 6);
  const diffList = diffs.length
    ? diffs.map((d) => `<li><b>${name(d.id)}</b> <span class="muted">${team(d.id)}</span>: owned by ${d.owners}/${a.followedCount} rivals, ${d.xp.toFixed(1)} xP next GW</li>`).join('')
    : '<li class="muted">None. Your team looks like your rivals\' teams.</li>';
  const capList = a.captains.slice(0, 5).map((c) => `${name(c.id)} (${c.count})`).join(', ');
  const chipWindowEnd = ctx.bootstrap.chips.filter((c) => c.start_event <= gw && c.stop_event >= gw).map((c) => c.stop_event)[0];
  const chipNotes = Object.entries(a.expiring)
    .map(([c, n]) => `${n} of ${a.followedCount} still have ${CHIP_LABELS[c]}`)
    .join('; ');

  return `
    <section class="card">
      <h2>Mini-leagues</h2>
      <div class="controls"><label>League <select data-ctl="league">${options}</select></label></div>
      <p>${headline || ''}</p>
      <div class="grid-wrap"><table class="mini wide league">
        <thead><tr><th>#</th><th>Team</th><th class="num">GW${rv.gw}</th><th class="num">Total</th><th class="num" title="Points ahead (+) or behind (−) you">Gap</th><th class="num" title="Projected GW${gw} points if they pick their best lineup from their GW${rv.gw} team">Proj.</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="muted small">Proj. = projected GW${gw} points, using each team as it was in GW${rv.gw} (rivals' transfers since then aren't included). C = their GW${rv.gw} captain. Green tags = chips they can still play now${chipWindowEnd ? ` (must be used by GW${chipWindowEnd})` : ''}: WC Wildcard, FH Free Hit, BB Bench Boost, TC Triple Captain.</p>
    </section>

    ${awardsCard(ctx, league)}

    ${movesCard(ctx, league)}

    ${h2hCard(ctx, league, a, my)}

    <section class="card">
      <h2>Players your rivals have that you don't</h2>
      <div class="grid-wrap"><table class="mini wide">
        <thead><tr><th>Player</th><th class="num">Owned</th><th class="num" title="Effective ownership: average multiplier (captain counts double)">EO</th><th class="num">xP GW${gw}</th></tr></thead>
        <tbody>${threatRows}</tbody>
      </table></div>
      <p class="muted small">When these players score, your rivals gain on you. If you're leading, consider getting the highest ones. If you're chasing, you can leave them and rely on your differentials.</p>
    </section>

    <section class="card">
      <h2>Your differentials</h2>
      <ul class="small">${diffList}</ul>
      <p class="muted small">Your players that a third or fewer of these rivals own. When they score, you gain ground.</p>
    </section>

    <section class="card">
      <h2>What your rivals did in GW${rv.gw}</h2>
      <p class="small"><b>Captains:</b> ${capList || '–'}</p>
      ${chipNotes ? `<p class="small"><b>Chips still to play${chipWindowEnd ? ` by GW${chipWindowEnd}` : ''}:</b> ${chipNotes}. Expect some to be used soon.</p>` : ''}
      <p class="muted small">Rivals' teams updated ${new Date(rv.updatedAt).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Their new transfers become public after each deadline.</p>
    </section>`;
}

function movesCard(ctx, league) {
  const rv = ctx.rivals;
  const r = rivalMoves(league, rv.managers);
  if (!r.rows.length) return '';
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const mine = new Set((ctx.team?.picks || []).map((p) => p.element));
  const own = (id) => (mine.has(id) ? ' <span class="badge ok" title="You have him">yours</span>' : '');
  const list = (arr) => arr.map((x) => `<button class="link plink" data-player="${x.id}">${name(x.id)}</button>${own(x.id)} (${x.n})`).join(', ') || '–';
  const rows = r.rows.map((x) => `<tr><td>${esc(x.team)}${x.chip ? ` <span class="chiptag">${esc(CHIP_LABELS[x.chip] || x.chip)}</span>` : ''}</td>
    <td class="small">${x.out.length ? x.out.map(name).join(', ') : '<span class="muted">none</span>'}</td>
    <td class="small">${x.in.length ? x.in.map((id) => name(id) + own(id)).join(', ') : '<span class="muted">none</span>'}${x.hits ? ` <span class="down">−${x.hits}</span>` : ''}</td></tr>`).join('');
  return `<section class="card">
    <h2>What your rivals changed for GW${rv.gw}</h2>
    <p class="small"><b>Most bought:</b> ${list(r.bought)}</p>
    <p class="small"><b>Most sold:</b> ${list(r.sold)}</p>
    <details><summary class="small">Every rival's changes</summary>
      <div class="grid-wrap"><table class="mini wide"><thead><tr><th>Team</th><th>Out</th><th>In</th></tr></thead><tbody>${rows}</tbody></table></div>
    </details>
    <p class="muted small">Compared with their squad the gameweek before. A Free Hit squad is shown but not counted, as it goes back the week after. Rivals' new transfers only become public after each deadline.</p>
  </section>`;
}

function awardsCard(ctx, league) {
  const rv = ctx.rivals;
  const rec = ctx.recent;
  const iPts = rec?.fields?.indexOf('points') ?? -1;
  const points = (id) => {
    if (iPts < 0) return 0;
    return (rec.players[id] || []).filter((r) => r[0] === rv.gw).reduce((a, r) => a + r[iPts], 0);
  };
  const awards = leagueAwards(league, rv.managers, points, CHIP_LABELS);
  if (!awards.length) return '';
  const pname = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  return `<section class="card awards">
    <h2>GW${rv.gw} awards: ${esc(league.name.trim())}</h2>
    <ul class="award-list">${awards.map((x) => `<li class="${x.who?.me ? 'me' : ''}"><span class="award-icon" aria-hidden="true">${x.icon}</span>
      <div><b>${esc(x.title)}</b><br><span class="small">${x.who ? `${esc(x.who.team)}${x.who.me ? ' (you!)' : ''}: ` : ''}${x.player ? `${pname(x.player)}, ` : ''}${esc(x.text)}</span></div></li>`).join('')}</ul>
    <p class="muted small">Captain, bench and hit awards only cover the rivals whose teams the site downloads. Screenshot it for the group chat.</p>
  </section>`;
}

function h2hCard(ctx, league, a, my) {
  const rv = ctx.rivals;
  const candidates = a.rows.filter((r) => !r.me && rv.managers[r.entry]);
  if (!candidates.length || !a.me) return '';
  // Default: the leader if you're chasing, the 2nd-placed team if you're top.
  let rival = candidates.find((r) => r.entry === state.rival);
  if (!rival) rival = a.me.rank === 1 ? candidates[0] : candidates.find((r) => r.rank < a.me.rank) || candidates[0];
  state.rival = rival.entry;
  const gws = [];
  for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
  const h = headToHead({
    myIds: my.picks.map((p) => p.element), rivalIds: rv.managers[rival.entry].picks.map((p) => p.element),
    playersById: ctx.playersById, proj: ctx.proj, gws, W: ctx.W,
  });
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const plist = (xs) => xs.slice(0, 8).map((x) => `<li>${name(x.id)} <span class="muted">${x.xp.toFixed(1)}</span></li>`).join('') || '<li class="muted">none</li>';
  const gap = a.me.total - rival.total; // + = you're ahead
  const sw = h.total;
  let verdict;
  if (gap < 0) {
    verdict = sw > 0
      ? `You're ${-gap} behind. Your squad is expected to gain about <b>${sw.toFixed(0)} pts</b> on theirs over GW${gws[0]}–${gws[gws.length - 1]}${sw >= -gap ? ', enough to catch them' : ''}.`
      : `You're ${-gap} behind, and their squad is expected to score about <b>${(-sw).toFixed(0)} pts</b> more than yours over GW${gws[0]}–${gws[gws.length - 1]}. You need your differentials (left) to beat expectations, or a change of approach: try league mode on the Transfers tab.`;
  } else {
    verdict = sw >= 0
      ? `You're ${gap} ahead, and expected to stretch the lead by about <b>${sw.toFixed(0)} pts</b> over GW${gws[0]}–${gws[gws.length - 1]}.`
      : `You're ${gap} ahead, but their squad is expected to score about <b>${(-sw).toFixed(0)} pts</b> more over GW${gws[0]}–${gws[gws.length - 1]}.`;
  }
  const opts = candidates.map((r) => `<option value="${r.entry}" ${r.entry === rival.entry ? 'selected' : ''}>${esc(r.team)} (${r.rank}${ord(r.rank)})</option>`).join('');
  const weekCells = h.weeks.map((w) => `<td class="num ${w.swing >= 0 ? 'up' : 'down'}">${w.swing >= 0 ? '+' : '−'}${Math.abs(w.swing).toFixed(1)}</td>`).join('');
  return `<section class="card">
    <h2>Head to head</h2>
    <div class="controls"><label>Against <select data-ctl="rival">${opts}</select></label></div>
    <p class="small">${verdict}</p>
    <div class="grid-wrap"><table class="mini wide"><thead><tr><th></th>${h.weeks.map((w) => `<th class="num">GW${w.gw}</th>`).join('')}</tr></thead>
      <tbody><tr><th>Your expected swing</th>${weekCells}</tr></tbody></table></div>
    <div class="h2h-cols">
      <div><h3 class="small">Only you have</h3><ul class="small">${plist(h.onlyMine)}</ul></div>
      <div><h3 class="small">Only they have</h3><ul class="small">${plist(h.onlyTheirs)}</ul></div>
    </div>
    <p class="muted small">${h.shared.length} players in common (they cancel out). Numbers are expected points over GW${gws[0]}–${gws[gws.length - 1]}.
      Their team is as it was in GW${rv.gw}; transfers they've made since become public after the deadline.</p>
  </section>`;
}

function ord(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

function bind(root, ctx, rerender) {
  root.querySelector('[data-ctl="league"]')?.addEventListener('change', (e) => { state.league = Number(e.target.value); state.rival = null; rerender(); });
  root.querySelector('[data-ctl="rival"]')?.addEventListener('change', (e) => { state.rival = Number(e.target.value); rerender(); });
}

export const rivalsView = { render, bind };
