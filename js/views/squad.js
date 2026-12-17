// The "Squad" tab: your current 15 players, with prices, form, fixtures and news.

import { chipProjection } from './chips.js';
import { price, ordinal, esc, ukDateTime } from '../format.js';
import { teamFixtures } from '../model/fixtures.js';
import { chipStatus } from '../model/chips.js';
import { mySquad } from '../settings.js';
import { weeklyAdvice } from '../model/advice.js';

const FIXTURES_SHOWN = 5;

const STATUS = {
  a: { label: 'Available', cls: 'ok' },
  d: { label: 'Doubtful', cls: 'warn' },
  i: { label: 'Injured', cls: 'bad' },
  s: { label: 'Suspended', cls: 'bad' },
  u: { label: 'Unavailable', cls: 'bad' },
  n: { label: 'Not in squad', cls: 'bad' },
};

export function fixtureChips(ctx, teamId, fromGw, count) {
  const toGw = Math.min(fromGw + count - 1, 38);
  return teamFixtures(ctx.fixtures, teamId, fromGw, toGw)
    .map(({ gw, matches }) => {
      if (!matches.length) return `<span class="fx fx-blank" title="GW${gw}: no match (blank)">–</span>`;
      const inner = matches
        .map((m) => {
          const opp = ctx.teamsById.get(m.opponent)?.short_name || '?';
          const label = m.home ? opp.toUpperCase() : opp.toLowerCase();
          return `<span class="fx fdr-${m.difficulty}" title="GW${gw}: ${opp} ${m.home ? '(home)' : '(away)'}, difficulty ${m.difficulty}">${label}</span>`;
        })
        .join('');
      return matches.length > 1 ? `<span class="fx-double" title="GW${gw}: double gameweek">${inner}</span>` : inner;
    })
    .join('');
}

function statusBadge(p) {
  const s = STATUS[p.status] || STATUS.a;
  const chance = p.chance_of_playing_next_round;
  const text = p.status === 'a' ? '' : chance != null ? `${s.label} · ${chance}%` : s.label;
  return text ? `<span class="badge ${s.cls}">${esc(text)}</span>` : '';
}

function playerCard(ctx, pick, fromGw) {
  const p = ctx.playersById.get(pick.element);
  if (!p) return '';
  const team = ctx.teamsById.get(p.team);
  const role = pick.is_captain ? '<span class="role">C</span>' : pick.is_vice_captain ? '<span class="role vice">V</span>' : '';
  const priceMove = p.cost_change_event ? `<span class="${p.cost_change_event > 0 ? 'up' : 'down'}">${p.cost_change_event > 0 ? '▲' : '▼'}</span>` : '';
  const news = p.news ? `<div class="news">${esc(p.news)}${p.news_added ? ` <span class="muted">(${ukDateTime(p.news_added)})</span>` : ''}</div>` : '';
  return `
    <article class="player ${p.status !== 'a' ? 'flagged' : ''}">
      <div class="player-top">
        <div class="player-name">
          <span class="pos pos-${p.position}">${p.position}</span>
          <strong>${esc(p.web_name)}</strong> ${role}
          <span class="muted">${esc(team?.short_name)}</span>
          ${statusBadge(p)}
        </div>
        <div class="player-stats">
          <span title="Current price">${price(p.now_cost)}${priceMove}</span>
          <span title="Average points over the last 30 days">Form <b>${p.form ?? '–'}</b></span>
          <span title="Total points this season">Pts <b>${p.total_points}</b></span>
          <span title="Expected points next gameweek (see the Lineup tab for why)">xP <b>${ctx.proj?.get(p.id)?.gws[fromGw]?.xp.toFixed(1) ?? '–'}</b></span>
        </div>
      </div>
      <div class="fixtures-row" aria-label="Next fixtures">${fixtureChips(ctx, p.team, fromGw, FIXTURES_SHOWN)}</div>
      ${news}
    </article>`;
}

function thisWeek(ctx, my) {
  let a;
  try {
    // Uses the longer chip projection if the Chips tab has already worked it out.
    a = weeklyAdvice(ctx, ctx.W, { squad: my.squad, ft: my.ft, bank: my.bank, sellPrices: my.sellPrices, proj: chipProjection(ctx).proj });
  } catch (err) {
    return '';
  }
  if (!a) return '';
  const tr = a.transfers.n === 0
    ? `<li><b>Transfers:</b> roll (save your transfer${my.ft === 1 ? '' : 's'})</li>`
    : a.transfers.moves.map((m) => `<li><b>Transfer:</b> ${esc(m.outName)} → <b>${esc(m.inName)}</b> (${esc(m.inTeam)}, ${price(m.price)})</li>`).join('')
      + (a.transfers.hits ? `<li class="risk">Includes a −${a.transfers.hitCost} hit</li>` : '');
  const chipNow = a.chips.find((c) => c.gw === a.gw);
  const nextChip = a.chips.filter((c) => c.gw && c.gw !== a.gw).sort((x, y) => x.gw - y.gw)[0];
  return `<section class="card this-week">
    <h2>This week's plan (GW${a.gw})</h2>
    <ol class="todo">
      ${tr}
      <li><b>Captain:</b> ${esc(a.lineup.captain.name)} · <b>Vice:</b> ${esc(a.lineup.vice.name)}</li>
      <li><b>Bench order:</b> ${a.lineup.bench.map((p) => esc(p.name)).join(', ')}</li>
      <li><b>Chip:</b> ${chipNow ? `play <b>${chipNow.label}</b>` : 'none'}${nextChip ? ` <span class="muted">(next: ${nextChip.label} in GW${nextChip.gw})</span>` : ''}</li>
    </ol>
    <p class="muted small">${a.transfers.n ? 'Captain, bench and chip timing assume you make these transfers. After you do, add them on the Transfers tab under "Transfers already made" and the other tabs will match. ' : ''}Details and reasons are on the Transfers, Lineup and Chips tabs.</p>
  </section>`;
}

function chipsSummary(ctx) {
  const nextGw = ctx.nextEvent?.id ?? 39;
  const list = chipStatus(ctx.bootstrap.chips, ctx.team.chips_used, nextGw);
  const item = (c) => {
    const window = `GW${c.start_event}–${c.stop_event}`;
    const detail = c.state === 'used' ? `used GW${c.usedIn}` : c.state === 'expired' ? 'expired' : c.state === 'upcoming' ? `from GW${c.start_event}` : `use by GW${c.stop_event}`;
    return `<li class="chip chip-${c.state}" title="${window}"><b>${c.label}</b><span>${detail}</span></li>`;
  };
  const firstHalfLeft = list.filter((c) => c.state === 'available' && c.stop_event < 38);
  const warn = firstHalfLeft.length
    ? `<p class="alert">⚠️ ${firstHalfLeft.length} chip${firstHalfLeft.length > 1 ? 's' : ''} must be used by the GW${firstHalfLeft[0].stop_event} deadline or ${firstHalfLeft.length > 1 ? 'they' : 'it'} will be lost: ${firstHalfLeft.map((c) => c.label).join(', ')}.</p>`
    : '';
  return `<section class="card"><h2>Chips</h2>${warn}<ul class="chips">${list.map(item).join('')}</ul></section>`;
}

export function renderSquad(ctx) {
  if (!ctx.team) {
    return `<section class="card">
      <h2>No team loaded yet</h2>
      <p>Add your FPL team ID to <code>config/team.json</code>. The README explains where to find it.</p>
    </section>`;
  }
  const t = ctx.team;
  const fromGw = ctx.nextEvent?.id ?? 38;
  const eh = t.entry_history || {};
  const my = mySquad(ctx); // includes any transfers you've told the site you've made
  const flagged = my.picks.map((pk) => ctx.playersById.get(pk.element)).filter((p) => p && p.status !== 'a');

  const starters = my.picks.filter((pk) => pk.position <= 11);
  const bench = my.picks.filter((pk) => pk.position > 11);

  return `
    ${thisWeek(ctx, my)}
    <section class="card summary">
      <h2>${esc(t.name)}</h2>
      <div class="stats-grid">
        <div><span>Total points</span><b>${ordinal(t.summary_overall_points)}</b></div>
        <div><span>Overall rank</span><b>${ordinal(t.summary_overall_rank)}</b></div>
        <div><span>GW${t.picks_event} points</span><b>${ordinal(eh.points)}</b></div>
        <div><span>Bank</span><b>${price(my.bank)}</b></div>
        <div><span>Team value (incl. bank)</span><b>${price(eh.value)}</b></div>
        <div><span>Flagged players</span><b class="${flagged.length ? 'warn-text' : ''}">${flagged.length}</b></div>
      </div>
      <p class="muted small">Squad as picked for GW${t.picks_event}${my.made.length ? `, plus ${my.made.length} transfer${my.made.length > 1 ? 's' : ''} you've entered` : ''}. Transfers you've made since then aren't public until the GW${fromGw} deadline passes; you can add them on the Transfers tab.</p>
    </section>
    ${chipsSummary(ctx)}
    <section class="card">
      <h2>Starting XI <span class="muted small">fixtures from GW${fromGw}</span></h2>
      ${starters.map((pk) => playerCard(ctx, pk, fromGw)).join('')}
      <h2 class="bench-title">Bench</h2>
      ${bench.map((pk) => playerCard(ctx, pk, fromGw)).join('')}
    </section>
    <p class="legend">Fixture colours: <span class="fx fdr-1">1</span><span class="fx fdr-2">2</span><span class="fx fdr-3">3</span><span class="fx fdr-4">4</span><span class="fx fdr-5">5</span> (easy → hard). CAPITALS = home, lower case = away.</p>`;
}
