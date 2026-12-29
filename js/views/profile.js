// Player profile: tap a player's name (or shirt on the pitch) anywhere on the site
// to see their recent scores, upcoming fixtures with predicted points, season stats,
// news, set pieces, bookings and price trend, in a pop-up.

import { esc, price, setPieces, ukDateTime } from '../format.js';
import { marketTrend, TREND_TEXT } from '../model/market.js';
import { suspensionText } from '../model/discipline.js';
import { nextFixtureText } from './pitch.js';
import { shirtSvg } from './kits.js';
import { loadWatch, toggleWatch } from '../watch.js';
import { loadWishes, toggleWish } from '../planner.js';
import { mySquad } from '../settings.js';
import { teamState } from '../model/season.js';

/** Last few gameweeks for a player from recent.json, as objects. */
export function recentRows(recent, id) {
  if (!recent?.players?.[id]) return [];
  const f = recent.fields;
  return recent.players[id].map((r) => Object.fromEntries(f.map((k, i) => [k, r[i]])));
}

function bars(rows) {
  const max = Math.max(10, ...rows.map((r) => r.points));
  return `<div class="bars" role="img" aria-label="Points in the last ${rows.length} gameweeks: ${rows.map((r) => `GW${r.gw} ${r.points}`).join(', ')}">
    ${rows.map((r) => `<div class="bar-col"><span class="bar-val">${r.points}</span><span class="bar ${r.minutes ? '' : 'dnp'}" style="height:${Math.max(2, (Math.max(r.points, 0) / max) * 60)}px"></span><span class="bar-lab">${r.gw}</span></div>`).join('')}
  </div>`;
}

const PART_LABELS = {
  appearance: 'Playing', goals: 'Goals', assists: 'Assists', cleanSheet: 'Clean sheet', conceded: 'Goals conceded', saves: 'Saves',
  defcon: 'Defensive actions', bonus: 'Bonus', cards: 'Cards', crowd: 'Popular with managers',
};

/** Where a player's expected points come from, in plain words. */
function whyPoints(ctx, p, pr, gw) {
  const fx = pr?.gws[gw]?.fixtures;
  if (!fx?.length) return '';
  const sum = (k) => fx.reduce((a, f) => a + (f.parts[k] || 0), 0);
  const rows = Object.keys(PART_LABELS).map((k) => [k, sum(k)]).filter(([, v]) => Math.abs(v) >= 0.05);
  const f = fx[0];
  const facts = [`<b>${p.willStart ? 'Starts, on your say' : `${Math.round(f.pStart * 100)}% chance of starting`}</b>${!p.willStart && f.pStart < 0.9 ? `, and worth ${pr.ifStarts.toFixed(1)} with a start` : ''}`];
  if (p.position === 'GKP' || p.position === 'DEF') facts.push(`${Math.round(Math.exp(-f.oppGoals) * 100)}% chance of a clean sheet`);
  else facts.push(`${esc(ctx.teamsById.get(p.team)?.name)} expected to score ${f.teamGoals.toFixed(1)}`);
  return `<details class="more"><summary>Why ${pr.gws[gw].xp.toFixed(1)} points in GW${gw}?</summary><p class="small">${facts.join('. ')}.</p>
    ${rows.map(([k, v]) => `<div class="kv"><span>${PART_LABELS[k]}</span><b>${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}</b></div>`).join('')}</details>`;
}

/** "Get", "Keep" and "Never buy" buttons that feed the planner. */
function planButtons(ctx, id) {
  if (!ctx.nextEvent || teamState(ctx.meta, ctx.team) !== 'ok') return '';
  const w = loadWishes(ctx.nextEvent.id);
  const own = mySquad(ctx).squad.some((p) => p.id === id);
  const b = (kind, off, on) => `<button class="wishbtn" data-plan="${kind}" data-id="${id}" aria-pressed="${w[kind].includes(id)}">${w[kind].includes(id) ? on : off}</button>`;
  return `<div class="wishrow">${own ? b('keep', 'Keep in my plan', '✓ Kept in your plan') : b('in', 'Get in my plan', '✓ In your plan') + b('avoid', 'Never buy', '✓ Never buying')}</div>`;
}

export function profileHtml(ctx, id) {
  const p = ctx.playersById.get(id);
  if (!p) return '<p>Player not found.</p>';
  const team = ctx.teamsById.get(p.team);
  const pr = ctx.proj.get(id);
  const rec = recentRows(ctx.recent, id);
  const tr = marketTrend(p, ctx.bootstrap.total_players);
  const sp = setPieces(p);
  const ban = suspensionText(p, ctx.played?.get(p.team) ?? 0);
  const gws = [];
  for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
  const total = gws.reduce((a, g) => a + (pr?.gws[g]?.xp ?? 0), 0);
  const n = (v, d = 2) => (Number(v) || 0).toFixed(d);
  const stat = (label, v) => `<div><span>${label}</span><b>${v}</b></div>`;

  return `
    <div class="profile-head">
      ${shirtSvg(team?.short_name, p.position)}
      <h2 id="profile-title">${esc(p.web_name)}</h2>
      <button class="watch-btn" data-watch="${p.id}" aria-pressed="${loadWatch().has(p.id)}">${loadWatch().has(p.id) ? '★ On your watchlist' : '☆ Add to watchlist'}</button>
      <div class="muted">${esc(team?.name)} · ${p.position} · ${price(p.now_cost)}${p.cost_change_start ? ` (${p.cost_change_start > 0 ? '+' : '−'}£${Math.abs(p.cost_change_start / 10).toFixed(1)}m this season)` : ''} · owned by ${p.selected_by_percent}%</div>
    </div>
    ${planButtons(ctx, id)}
    ${p.news ? `<p class="news">${esc(p.news)}${p.news_added ? ` <span class="muted small">(${esc(ukDateTime(p.news_added))})</span>` : ''}</p>` : ''}
    ${ban ? `<p class="news">🟨 ${esc(ban)}</p>` : ''}
    ${tr.level ? `<p class="trend ${tr.level}">${tr.level.startsWith('up') ? '💹' : '📉'} ${esc(TREND_TEXT[tr.level])} (${tr.netText} net transfers this week)</p>` : ''}
    ${sp ? `<p class="small">🎯 ${esc(sp)}</p>` : ''}

    <h3>Next ${gws.length} gameweeks <span class="muted small">(${total.toFixed(1)} xP)</span></h3>
    <div class="scroll"><table class="table"><thead><tr>${gws.map((g) => `<th class="num">GW${g}</th>`).join('')}</tr></thead>
      <tbody><tr>${gws.map((g) => `<td class="num">${esc(nextFixtureText(ctx, id, g))}</td>`).join('')}</tr>
      <tr>${gws.map((g) => `<td class="num"><b>${(pr?.gws[g]?.xp ?? 0).toFixed(1)}</b></td>`).join('')}</tr></tbody></table></div>
    <p class="muted small">Capitals = home.</p>
    ${whyPoints(ctx, p, pr, gws[0])}

    ${rec.length ? `<h3>Last ${rec.length} gameweeks</h3>${bars(rec)}
    <div class="scroll"><table class="table"><thead><tr><th>GW</th><th class="num">Mins</th><th class="num">Pts</th><th class="num">xG</th><th class="num">xA</th><th class="num">DC</th><th class="num">Bonus</th></tr></thead>
      <tbody>${rec.slice().reverse().map((r) => `<tr><td>${r.gw}</td><td class="num">${r.minutes}</td><td class="num"><b>${r.points}</b></td><td class="num">${n(r.xg)}</td><td class="num">${n(r.xa)}</td><td class="num">${r.dc ?? 0}</td><td class="num">${r.bonus}</td></tr>`).join('')}</tbody></table></div>` : ''}

    <h3>Season so far</h3>
    <div class="stats-grid">
      ${stat('Points', p.total_points)}${stat('Per match', p.points_per_game)}${stat('Form', p.form)}
      ${stat('Minutes', p.minutes)}${stat('Goals', p.goals_scored)}${stat('Assists', p.assists)}
      ${stat('xG', n(p.expected_goals))}${stat('xA', n(p.expected_assists))}${stat('Bonus', p.bonus)}
      ${p.position === 'GKP' || p.position === 'DEF' ? stat('Clean sheets', p.clean_sheets) + stat('Conceded', p.goals_conceded) : stat('xG/90', n(p.expected_goals_per_90))}
      ${p.position === 'GKP' ? stat('Saves', p.saves) : stat('DC/90', n(p.defensive_contribution_per_90, 1))}
      ${stat('Yellows', p.yellow_cards)}
    </div>`;
}

let dialog = null;
export function openProfile(ctx, id) {
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.className = 'profile';
    dialog.setAttribute('aria-labelledby', 'profile-title');
    document.body.append(dialog);
    // If the watchlist changed, redraw the page behind so it shows.
    dialog.addEventListener('close', () => {
      if (dialog.dataset.changed) { delete dialog.dataset.changed; window.dispatchEvent(new Event('fpl:rerender')); }
    });
    dialog.addEventListener('click', (e) => {
      const w = e.target.closest('[data-watch]');
      if (w) {
        const on = toggleWatch(Number(w.dataset.watch));
        w.textContent = on ? '★ On your watchlist' : '☆ Add to watchlist';
        w.setAttribute('aria-pressed', String(on));
        dialog.dataset.changed = '1';
        return;
      }
      const pl = e.target.closest('[data-plan]');
      if (pl) {
        toggleWish(ctx.nextEvent.id, pl.dataset.plan, Number(pl.dataset.id));
        pl.closest('.wishrow').outerHTML = planButtons(ctx, Number(pl.dataset.id));
        dialog.dataset.changed = '1';
        return;
      }
      if (e.target === dialog || e.target.closest('[data-act="close-profile"]')) dialog.close();
    });
  }
  dialog.innerHTML = `<button class="link close" data-act="close-profile" aria-label="Close">✕</button><div class="profile-body">${profileHtml(ctx, id)}</div>`;
  dialog.showModal();
  dialog.scrollTop = 0;
}
