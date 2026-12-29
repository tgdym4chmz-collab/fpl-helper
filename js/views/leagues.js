// "Leagues": where you stand, who your rivals captain, which of their players can
// hurt you, and which of yours can win you ground.

import { esc } from '../format.js';
import { analyseLeague, headToHead, rivalSquad } from '../model/rivals.js';
import { mySquad } from '../settings.js';

const state = { league: null, rival: null };
const CHIP_SHORT = { wildcard: ['WC', 'Wildcard'], freehit: ['FH', 'Free Hit'], bboost: ['BB', 'Bench Boost'], '3xc': ['TC', 'Triple Captain'] };
const ord = (n) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

function render(ctx) {
  const rv = ctx.rivals;
  if (!rv?.leagues?.length) return '<section class="card"><h2>Leagues</h2><p>Your mini-leagues appear here after the next data update.</p></section>';
  const league = rv.leagues.find((l) => l.id === state.league) || rv.leagues[0];
  const gw = ctx.projFrom;
  const my = mySquad(ctx);
  const a = analyseLeague({ league, managers: rv.managers, myIds: my.picks.map((p) => p.element), playersById: ctx.playersById, proj: ctx.proj, gw, chips: ctx.bootstrap.chips, W: ctx.W });
  const name = (id) => `<button class="link plink" data-player="${id}">${esc(ctx.playersById.get(id)?.web_name ?? '?')}</button>`;
  const me = a.me;
  const tabs = rv.leagues.map((l) => { const m = l.entries.find((e) => e.me); return `<button data-league="${l.id}" aria-pressed="${l.id === league.id}">${esc(l.name.trim())}${m ? `<small>${ord(m.rank)} of ${l.size}</small>` : ''}</button>`; }).join('');

  const rows = a.rows.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}${r.last_rank && r.last_rank !== r.rank ? (r.rank < r.last_rank ? '<span class="pos">▲</span>' : '<span class="neg">▼</span>') : ''}</td>
    <td><b>${esc(r.team)}</b>${r.followed && r.captain ? `<small>C: ${name(r.captain)}${(r.chipsLeft || []).map((c) => ` <span class="chiptag" title="${CHIP_SHORT[c]?.[1]} still to play">${CHIP_SHORT[c]?.[0] || c}</span>`).join('')}</small>` : ''}</td>
    <td class="num">${r.event_total}</td><td class="num"><b>${r.total}</b></td><td class="num ${r.gap > 0 ? 'neg' : 'pos'}">${r.me ? '' : r.gap > 0 ? `+${r.gap}` : `−${Math.abs(r.gap)}`}</td></tr>`).join('');

  const bar = (share) => `<span class="bar-bg"><span style="width:${Math.round(share * 100)}%"></span></span>`;
  const threat = a.threats.slice(0, 5).map((t) => `<div class="own"><span>${name(t.id)} <small>${t.xp.toFixed(1)} pts expected</small></span>${bar(t.share)}<b>${t.owners}/${a.followedCount}</b></div>`).join('');
  const edge = a.differentials.filter((d) => d.xp > 1).slice(0, 5).map((t) => `<div class="own"><span>${name(t.id)} <small>${t.xp.toFixed(1)} pts expected</small></span>${bar(t.share)}<b>${t.owners}/${a.followedCount}</b></div>`).join('');

  const lead = a.rows[0];
  const second = a.rows.find((r) => r.rank === 2);
  const line = !me ? '' : me.rank === 1 ? `You're top${second ? `, ${me.total - second.total} points clear` : ''}.` : `You're ${ord(me.rank)}, ${lead.total - me.total} points behind ${esc(lead.team)} with ${38 - gw + 1} gameweeks to go.`;

  return `<div class="seg wide" role="group" aria-label="League">${tabs}</div>
    <section class="card"><p class="lead">${line}</p>
      <div class="twocol"><div><h2>Danger players</h2><p class="muted small">Your rivals own them and you don't. You lose ground when they score.</p>${threat || '<p>None. You own everyone popular.</p>'}</div>
      <div><h2>Your edge</h2><p class="muted small">You own them and few rivals do. You gain ground when they score.</p>${edge || '<p>None right now.</p>'}</div></div></section>
    ${h2h(ctx, a, my, name)}
    <section class="card"><h2>Table</h2><div class="scroll"><table class="table league"><thead><tr><th></th><th>Team</th><th class="num">GW${rv.gw}</th><th class="num">Total</th><th class="num">v you</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small">C = their GW${rv.gw} captain. Tags are first-half chips they can still play. Rivals' new teams only become public after each deadline.</p></section>`;
}

function h2h(ctx, a, my, name) {
  const rv = ctx.rivals;
  const them = a.rows.filter((r) => !r.me && rv.managers[r.entry]?.picks?.length);
  if (!them.length || !a.me) return '';
  const rival = them.find((r) => r.entry === state.rival) || [...them].reverse().find((r) => r.rank < a.me.rank) || them[0];
  const gws = [];
  for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
  const h = headToHead({ myIds: my.picks.map((p) => p.element), rivalIds: rivalSquad(rv.managers[rival.entry]).map((p) => p.element), playersById: ctx.playersById, proj: ctx.proj, gws, W: ctx.W });
  const col = (xs) => xs.slice(0, 7).map((x) => `<div>${name(x.id)} <small>${x.xp.toFixed(0)}</small></div>`).join('') || '<div class="muted">None</div>';
  const gap = a.me.total - rival.total;
  return `<section class="card"><h2>Head to head</h2>
    <label class="field">Compare with <select data-rival>${them.map((r) => `<option value="${r.entry}" ${r === rival ? 'selected' : ''}>${ord(r.rank)} ${esc(r.team)}</option>`).join('')}</select></label>
    <p>You're <b>${Math.abs(gap)} points ${gap >= 0 ? 'ahead' : 'behind'}</b>. As things stand, your squad is expected to ${h.total >= 0 ? 'gain' : 'lose'} about <b class="${h.total >= 0 ? 'pos' : 'neg'}">${Math.abs(h.total).toFixed(0)}</b> on theirs over 6 gameweeks${h.total < 0 ? ', before the transfers in your plan' : ''}.</p>
    <div class="twocol tight"><div><h3>Only you</h3>${col(h.onlyMine)}</div><div><h3>Only them</h3>${col(h.onlyTheirs)}</div></div></section>`;
}

function bind(root, ctx, rerender) {
  root.querySelectorAll('[data-league]').forEach((b) => b.addEventListener('click', () => { state.league = Number(b.dataset.league); state.rival = null; rerender(); }));
  root.querySelector('[data-rival]')?.addEventListener('change', (e) => { state.rival = Number(e.target.value); const y = scrollY; rerender(); scrollTo(0, y); });
}

export const leaguesView = { render, bind };
