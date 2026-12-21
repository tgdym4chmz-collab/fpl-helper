// The "Home" tab: the plan in plain words. What to do before the next deadline,
// the plan for the weeks after, chips, leagues, and how the site works.
// The other tabs have the details and the reasons.

import { esc, price, ukDateTime, countdown, timeAgo } from '../format.js';
import { mySquad, loadSettings, saveSettings } from '../settings.js';
import { weeklyAdvice } from '../model/advice.js';
import { describeStep } from '../model/plan.js';
import { isFetchDue } from '../../scripts/lib/schedule.mjs';
import { chipProjection } from './chips.js';
import { renderPitch } from './pitch.js';
import { newsCard } from './news.js';
import { whatsNewCard } from './whatsnew.js';
import { rateTeam } from '../model/rating.js';
import { buildIcs } from '../ics.js';
import { reviewCard, recentWeeksCard } from './review.js';
import { loadWatch } from '../watch.js';
import { rotationRisks, busyGameweeks } from '../model/rotation.js';
import { predictionReport, actualPoints } from '../model/report.js';
import { suspensionRisk } from '../model/discipline.js';
import { lineChart, bindCharts, compactNumber } from './charts.js';
import { marketTrend, nextPriceChange, TREND_TEXT } from '../model/market.js';
import { squadForGw } from './lineup.js';
import { pickLineup, pickCaptains } from '../model/lineup.js';

const AHEAD_WEEKS = 5;
let shown = null; // the advice on screen, for the "I've made these" button
let teamView = 'now'; // the pitch: 'now' (your squad) or 'after' (after the suggested transfers)

const tabLink = (tab, text) => `<a href="#${tab}">${text}</a>`;

/** When the scheduled job will next download data (it runs at 17 minutes past each hour). */
export function nextRefresh(ctx, now = new Date()) {
  const deadlines = ctx.bootstrap.events.map((e) => e.deadline_time);
  const priceChangeTimes = ctx.bootstrap.rules.price_change_deadlines || [];
  for (let h = 0; h < 48; h++) {
    const t = new Date(now);
    t.setUTCMinutes(17, 0, 0);
    t.setUTCHours(t.getUTCHours() + h);
    if (t <= now) continue;
    if (isFetchDue({ now: t, lastUpdated: ctx.meta.updatedAt, deadlines, priceChangeTimes, kickoffs: ctx.fixtures.map((f) => f.kickoff_time).filter(Boolean) }).due) return t;
  }
  return null;
}

function priceHint(ctx, a) {
  const rising = a.transfers.moves
    .map((m) => ({ m, t: marketTrend(ctx.playersById.get(m.in), ctx.bootstrap.total_players) }))
    .filter((x) => x.t.level === 'up' || x.t.level === 'up2');
  if (!rising.length) return '';
  const next = nextPriceChange(ctx.bootstrap.rules.price_change_deadlines);
  return `<div class="small trend up">💹 ${rising.map((x) => `<b>${esc(x.m.inName)}</b>`).join(' and ')} ${rising.length > 1 ? 'are' : 'is'} being bought a lot,
    so the price may rise${next ? ` at the next change (${ukDateTime(next.toISOString())})` : ''}. If you're happy with the move, doing it before then saves money.
    ${tabLink('transfers', 'Price watch')}</div>`;
}

function captainFixture(ctx, a) {
  const fx = ctx.proj.get(a.lineup.captain.id)?.gws[a.gw]?.fixtures || [];
  if (!fx.length) return '';
  const f = fx[0];
  return `. ${fx.length > 1 ? 'Two matches this week' : `${f.home ? 'At home to' : 'Away at'} ${ctx.teamsById.get(f.opponent)?.name ?? '?'}`}`;
}

// Players (yours, or ones the site suggests buying) one booking away from a ban.
function bookingNote(ctx, my, a) {
  const ids = new Set([...my.squad.map((p) => p.id), ...a.transfers.moves.map((m) => m.in)]);
  const near = [...ids].map((id) => ctx.playersById.get(id)).filter(Boolean)
    .map((p) => ({ p, r: suspensionRisk(p, ctx.played?.get(p.team) ?? 0) }))
    .filter(({ r }) => r && r.needed === 1);
  if (!near.length) return '';
  const names = near.map(({ p, r }) => `<b>${esc(p.web_name)}</b> (${r.matchesLeft} match${r.matchesLeft === 1 ? '' : 'es'} to go)`);
  return `<li><b>🟨 Booking watch:</b> ${names.join(', ')} ${near.length === 1 ? 'is' : 'are'} one yellow card from a ${near[0].r.ban === 1 ? 'one-match' : `${near[0].r.ban}-match`} ban.
    <div class="small muted">No need to sell: a ban only costs one match. But if they get booked, the site will show them as suspended and pick around them; keep a decent bench just in case.</div></li>`;
}

function stepsCard(ctx, my, a) {
  const deadline = ctx.nextEvent;
  const left = countdown(deadline.deadline_time);
  const done = my.made.map((m) => `${esc(ctx.playersById.get(m.out)?.web_name)} → <b>${esc(ctx.playersById.get(m.in)?.web_name)}</b>`);
  const sug = a.transfers.moves.map((m) => `Sell <b>${esc(m.outName)}</b>, buy <b>${esc(m.inName)}</b> (${esc(m.inTeam)}, ${price(m.price)})`);

  let transfers;
  if (done.length) {
    transfers = `<li class="done">✅ <b>Transfers done:</b> ${done.join(', ')}. <button class="link" data-act="undo-made">Undo</button>
      ${sug.length ? `<div>Also worth doing: ${sug.join('; ')}${a.transfers.hits ? ` (includes a −${a.transfers.hitCost} hit)` : ''}.</div>` : ''}</li>`;
  } else if (sug.length) {
    transfers = `<li><b>Transfers</b> (${my.ft} free):<ul>${sug.map((t) => `<li>${t}</li>`).join('')}</ul>
      ${a.transfers.hits ? `<div class="risk small">Includes a −${a.transfers.hitCost} points hit; the gain still beats it.</div>` : ''}
      <div class="small">Expected gain: ${a.transfers.gain1.toFixed(1)} pts this week, ${a.transfers.gain6.toFixed(1)} over 6 weeks.</div>
      ${priceHint(ctx, a)}
      <button data-act="made-all">I've made ${sug.length > 1 ? 'these transfers' : 'this transfer'}</button>
      <span class="muted small">(or ${tabLink('transfers', 'enter different ones')})</span></li>`;
  } else {
    transfers = `<li><b>Transfers:</b> none. Save your transfer${my.ft === 1 ? '' : 's'}: you'll have ${Math.min(my.maxFt, my.ft + 1)} next week.</li>`;
  }

  const chipNow = a.chips.find((c) => c.gw === a.gw);
  return `<section class="card this-week">
    <h2>Before the GW${a.gw} deadline <span class="muted small">${left ? `${left} left` : 'passed'} · ${ukDateTime(deadline.deadline_time)}</span></h2>
    <ol class="todo">
      ${transfers}
      <li><b>Captain:</b> ${esc(a.lineup.captain.name)} · <b>Vice:</b> ${esc(a.lineup.vice.name)}
        <div class="small muted">${esc(a.lineup.captain.name)} is expected to score ${a.lineup.captain.xp.toFixed(1)} (so ${(a.lineup.captain.xp * 2).toFixed(1)} as captain), against ${a.lineup.vice.xp.toFixed(1)} for ${esc(a.lineup.vice.name)}${captainFixture(ctx, a)}.${a.lineup.captain.xp - a.lineup.vice.xp < 0.5 ? ` It's a close call, so either is fine; check team news before the deadline.` : ''}</div></li>
      ${bookingNote(ctx, my, a)}
      <li><b>Starting XI</b> (${a.lineup.formation}). <b>Bench order:</b> ${a.lineup.bench.map((p) => esc(p.name)).join(', ')}. ${tabLink('lineup', 'Details')}</li>
      <li><b>Chip:</b> ${chipNow ? `play your <b>${chipNow.label}</b>. ${tabLink('chips', 'Why')}` : 'none this week.'}</li>
      <li><b>A few hours before the deadline:</b> check this page again in case of injury news.</li>
    </ol>
    ${a.flagged.length ? `<p class="small">⚠️ Keep an eye on: ${a.flagged.map((f) => `<b>${esc(f.name)}</b> (${esc(f.news || 'flagged')})`).join('; ')}</p>` : ''}
    <p class="muted small">FPL keeps your changes private until the deadline, so the site can't see them until then.
      ${done.length ? '' : `When you've made your transfers, tap the button above: everything else (lineup, captain, the plan below) then updates to match your new squad.`}</p>
  </section>`;
}

// Your team on a pitch. "Now" is your squad as the site knows it (including
// transfers you've told it about), in its best lineup, with suggested sales
// marked. "After" previews the squad once the suggested transfers are made.
function teamCard(ctx, my, a) {
  const gw = a.gw;
  const hasMoves = a.transfers.moves.length > 0;
  const view = hasMoves ? teamView : 'now';
  const marks = new Map();
  for (const m of my.made) marks.set(m.in, { type: 'new', label: 'NEW', title: 'You bought him this week' });
  let t;
  if (view === 'after') {
    for (const m of a.transfers.moves) marks.set(m.in, { type: 'new', label: 'IN', title: `Suggested: replaces ${m.outName}` });
    t = {
      starters: a.lineup.starters, bench: a.lineup.bench,
      captainId: a.lineup.captain.id, viceId: a.lineup.vice.id,
    };
  } else {
    for (const m of a.transfers.moves) marks.set(m.out, { type: 'out', label: `→ ${m.inName}`, title: `Suggested: sell for ${m.inName}` });
    const rec = pickLineup(squadForGw(ctx, my.picks, gw));
    const caps = pickCaptains(rec.starters, ctx.W.captainRiskAversion);
    t = { starters: rec.starters, bench: rec.bench, captainId: caps.captain.id, viceId: caps.vice.id };
  }
  const total = t.starters.reduce((s, x) => s + x.xp, 0) + (t.starters.find((x) => x.id === t.captainId)?.xp ?? 0);
  const toggle = hasMoves
    ? `<div class="seg" role="group" aria-label="Which team to show">
        <button data-team="now" class="${view === 'now' ? 'on' : ''}">Now</button>
        <button data-team="after" class="${view === 'after' ? 'on' : ''}">After suggested transfers</button>
      </div>`
    : '';
  return `<section class="card">
    <h2>Your team for GW${gw} <span class="muted small">${total.toFixed(1)} pts expected</span></h2>
    ${toggle}
    ${renderPitch(ctx, { ...t, gw, marks })}
    <p class="muted small">Best lineup and captain for ${view === 'after' ? 'the squad after the suggested transfers' : 'your current squad'}.
      Under each name: next opponent (CAPITALS = home) and expected points (captain's doubled).
      ${view === 'now' && hasMoves ? 'Red = suggested sale. ' : ''}${my.made.length ? 'Green NEW = transfers you\'ve told the site about. ' : ''}Yellow = injury or suspension doubt.</p>
  </section>`;
}

function aheadCard(ctx, a) {
  if (!a.ahead.length) return '';
  const dl = (gw) => ctx.bootstrap.events.find((e) => e.id === gw)?.deadline_time;
  let prev = dl(a.gw);
  const rows = a.ahead.map((st) => {
    const d = dl(st.gw);
    const days = d && prev ? (new Date(d) - new Date(prev)) / 864e5 : null;
    prev = d;
    const quick = days != null && days < 3.5 ? `<div class="small warn-text">Only ${days < 1 ? `${Math.round(days * 24)} hours` : `${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'}`} after the last deadline</div>` : '';
    return `<tr><td>GW${st.gw}<div class="muted small">${esc(ukDateTime(d))}</div>${quick}</td><td>${esc(describeStep(st))}</td></tr>`;
  }).join('');
  return `<section class="card">
    <h2>The plan for the next few weeks</h2>
    <div class="grid-wrap"><table class="mini wide"><tbody>${rows}</tbody></table></div>
    <p class="muted small">Not just week by week: each week's transfers are chosen looking 6 weeks ahead, and the plan
      weighs making a move now against saving the transfer so you have 2 later. It's worked out again every time the data
      updates, so later weeks will change as injuries, form and prices change. Only this week's step is a firm recommendation.</p>
    <p><button data-act="calendar">📅 Add all deadlines to my calendar</button>
      <span class="muted small">Downloads a calendar file with every deadline left this season and a reminder 3 hours before each.</span></p>
  </section>`;
}

function chipsCard(a) {
  if (!a.chips.length) return '';
  const lines = a.chips.map((c) => {
    if (c.gw) return `<li><b>${c.label}</b> (GW${c.start}–${c.stop}): play in <b>GW${c.gw}</b></li>`;
    if (c.hold) return `<li><b>${c.label}</b> (GW${c.start}–${c.stop}): hold for a double or blank gameweek</li>`;
    return `<li><b>${c.label}</b> (GW${c.start}–${c.stop}): no good week yet</li>`;
  }).join('');
  return `<section class="card"><h2>Chips</h2><ul class="small">${lines}</ul>
    <p class="muted small">${tabLink('chips', 'Season chip map and reasons')}</p></section>`;
}

// Team rating: your squad against the best one the same money could buy. Worked out
// once per set of projections and squad (it takes a moment), then reused.
const ratingCache = new WeakMap();
function ratingCard(ctx, my) {
  const key = my.squad.map((p) => p.id).join(',') + '|' + my.bank;
  let r = ratingCache.get(ctx.proj)?.[key];
  if (!r) {
    const gws = [];
    for (let g = ctx.projFrom; g <= ctx.projTo; g++) gws.push(g);
    r = rateTeam({ squad: my.squad, bank: my.bank, sellPrices: my.sellPrices, players: ctx.bootstrap.players, proj: ctx.proj, gws, rules: ctx.bootstrap.rules, W: ctx.W });
    r.gws = gws;
    ratingCache.set(ctx.proj, { ...(ratingCache.get(ctx.proj) || {}), [key]: r });
  }
  const band = r.score >= 95 ? ['ok', 'Excellent'] : r.score >= 90 ? ['ok', 'Good'] : r.score >= 85 ? ['warn', 'OK'] : ['bad', 'Needs work'];
  const range = `GW${r.gws[0]}–${r.gws[r.gws.length - 1]}`;
  return `<section class="card rating">
    <h2>Team rating</h2>
    <div class="rating-row">
      <div class="rating-score ${band[0]}" aria-label="Rating ${r.score} out of 100"><b>${r.score}</b><span>/100</span></div>
      <div class="small">
        <b>${band[1]}.</b> Your squad is expected to score <b>${r.mine.toFixed(0)}</b> points over ${range} (best XI and captain each week).
        The best squad money could buy for your ${price(r.budget)} would score about <b>${r.best.toFixed(0)}</b>.
        <div class="meter" role="presentation"><span style="width:${r.score}%"></span></div>
      </div>
    </div>
    ${r.upgrades.length ? `<h3>Weakest spots</h3>
    <ul class="small">${r.upgrades.map((u) => `<li><b>${esc(u.out.web_name)}</b>: ${esc(u.in.web_name)} (${esc(ctx.teamsById.get(u.in.team)?.short_name)}, ${price(u.in.now_cost)}) is expected to score <b>${u.gain.toFixed(1)}</b> more over ${range}. You can afford that now.</li>`).join('')}</ul>
    <p class="muted small">This is a check-up, not advice to make all of these: each transfer beyond your free ones costs 4 points. The steps above already weigh that up.</p>` : ''}
    <p class="muted small">No squad scores 100 every week: injuries, form and fixtures keep changing. 95+ is excellent and 90+ is good. If it drops below about 85, look at the Chips tab: it may be a good time for a Wildcard.</p>
  </section>`;
}

// How close were last gameweek's predictions? Only once a predicted gameweek has finished.
function reportCard(ctx) {
  const pr = ctx.predictions;
  if (!pr || pr.season !== ctx.season || !ctx.recent) return '';
  const finished = new Set(ctx.bootstrap.events.filter((e) => e.finished).map((e) => e.id));
  const gw = Object.keys(pr.gws).map(Number).filter((g) => finished.has(g) && ctx.recent.gameweeks.includes(g)).pop();
  if (!gw) return '';
  const picks = ctx.team?.picks_event === gw ? ctx.team.picks : null;
  const r = predictionReport(pr.gws[gw], actualPoints(ctx.recent, gw), picks);
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const cap = r.team?.captain;
  return `<section class="card">
    <h2>How did the GW${gw} predictions do?</h2>
    <ul class="small">
      ${r.team ? `<li><b>Your team:</b> predicted ${r.team.predicted.toFixed(0)}, scored <b>${r.team.actual}</b> (before any hits).
        ${r.team.actual >= r.team.predicted ? 'Better than expected.' : 'Below what was expected; that happens in about half of weeks.'}</li>` : ''}
      ${cap ? `<li><b>Your captain</b> ${name(cap.id)}: predicted ${cap.xp.toFixed(1)}, scored <b>${cap.points}</b> (×${cap.multiplier} = ${cap.points * cap.multiplier}).</li>` : ''}
      <li><b>The site's top 10 picks</b> scored <b>${r.topAvgPts.toFixed(1)}</b> each on average (predicted ${r.topAvgXp.toFixed(1)}), against ${r.avgPlayed.toFixed(1)} for the average player who played. ${r.hits} of the 10 got 6 or more.</li>
      <li><b>Average miss</b> across ${r.count} players: ${r.mae.toFixed(1)} points. Football is random, so single weeks always miss; what matters is being right on average.</li>
    </ul>
    <details><summary class="small">Top 10 predicted v actual</summary>
      <table class="mini"><tbody>${r.top.map((t) => `<tr><td><button class="link plink" data-player="${t.id}">${name(t.id)}</button></td><td class="num">${t.xp.toFixed(1)}</td><td class="num"><b>${t.points}</b></td></tr>`).join('')}</tbody></table>
    </details>
    <p class="muted small">Predictions are saved just before each deadline, so this is a fair test: nothing is changed afterwards.</p>
  </section>`;
}

// Busy periods: matches on short rest, and your players who might be rested.
function rotationCard(ctx, my) {
  const gws = [];
  for (let g = ctx.projFrom; g <= Math.min(ctx.projFrom + 4, 38); g++) gws.push(g);
  const busy = busyGameweeks(ctx.fixtures, gws);
  if (!busy.length) return '';
  const risks = rotationRisks({ squad: my.squad, fixtures: ctx.fixtures, proj: ctx.proj, gws });
  const byPlayer = new Map();
  for (const r of risks) { if (!byPlayer.has(r.id)) byPlayer.set(r.id, []); byPlayer.get(r.id).push(r); }
  const name = (id) => esc(ctx.playersById.get(id)?.web_name ?? '?');
  const opp = (r) => { const n = ctx.teamsById.get(r.opponent)?.short_name ?? '?'; return r.home ? n.toUpperCase() : n.toLowerCase(); };
  const list = [...byPlayer].map(([id, rs]) => `<li><button class="link plink" data-player="${id}"><b>${name(id)}</b></button>
    <span class="muted">(starts ${Math.round(rs[0].pStart * 100)}% when fit)</span>: ${rs.map((r) => `GW${r.gw} ${esc(opp(r))}, ${Math.floor(r.days)} days after the last match`).join('; ')}</li>`).join('');
  return `<section class="card">
    <h2>Busy weeks: rotation watch</h2>
    <p class="small">GW${busy.join(', GW')} ${busy.length === 1 ? 'has' : 'have'} matches less than 4 days after the team's previous one. Managers rest players more then, so check team news close to those deadlines.</p>
    ${list ? `<p class="small"><b>Your players most at risk</b> (they don't always start):</p><ul class="small">${list}</ul>` : '<p class="small">Your players all start nearly every match, so they\'re lower risk, but even regular starters can be rested.</p>'}
    <p class="muted small">Only league matches are counted: cup games in between make rotation more likely. Keep a bench that can come in.</p>
  </section>`;
}

// Latest team news for your players (and ones the site suggests buying), newest first.
function teamNewsCard(ctx, my, a) {
  const ids = new Set([...my.squad.map((p) => p.id), ...(a?.transfers.moves || []).map((m) => m.in)]);
  const now = Date.now();
  const items = (ctx.originalPlayers || ctx.bootstrap.players)
    .filter((p) => ids.has(p.id) && p.news && p.news_added)
    .sort((x, y) => new Date(y.news_added) - new Date(x.news_added));
  if (!items.length) return '';
  const fresh = (p) => now - new Date(p.news_added) < 24 * 3600e3;
  const anyFresh = items.some(fresh);
  return `<section class="card">
    <h2>Team news for your players${anyFresh ? ' <span class="badge warn">new</span>' : ''}</h2>
    <ul class="small news-list">${items.map((p) => `<li class="${fresh(p) ? 'fresh' : ''}">
      ${fresh(p) ? '<span class="badge warn">NEW</span> ' : ''}<button class="link plink" data-player="${p.id}"><b>${esc(p.web_name)}</b></button>: ${esc(p.news)}
      <span class="muted">· ${esc(timeAgo(p.news_added))}</span>${ids.has(p.id) && !my.squad.some((q) => q.id === p.id) ? ' <span class="muted">(suggested buy)</span>' : ''}</li>`).join('')}</ul>
    <p class="muted small">From FPL, newest first; "NEW" = in the last 24 hours. FPL updates news after press conferences, usually 1–2 days before a deadline.
      Heard something newer? Set it yourself on the ${tabLink('squad', 'Squad tab')} under "Your team news".</p>
  </section>`;
}

// Likely price changes at the next overnight update, for the players you care about:
// your squad, the suggested buys, players in your own transfer plan and your watchlist.
function priceCard(ctx, my, a) {
  const next = nextPriceChange(ctx.bootstrap.rules.price_change_deadlines);
  const groups = new Map(); // id -> label
  for (const p of my.squad) groups.set(p.id, 'yours');
  for (const m of a?.transfers.moves || []) if (!groups.has(m.in)) groups.set(m.in, 'suggested buy');
  try {
    const d = JSON.parse(localStorage.getItem('fpl-helper-draft') || '{}');
    for (const m of d.moves || []) if (!groups.has(m.in)) groups.set(m.in, 'in your plan');
  } catch { /* no plan */ }
  for (const id of loadWatch()) if (!groups.has(id)) groups.set(id, 'watchlist');
  const total = ctx.bootstrap.total_players;
  const rows = [...groups].map(([id, label]) => ({ p: ctx.playersById.get(id), label })).filter((r) => r.p)
    .map((r) => ({ ...r, t: marketTrend(r.p, total) })).filter((r) => r.t.level)
    .sort((x, y) => Math.abs(y.t.ratio) - Math.abs(x.t.ratio));
  const watchCount = loadWatch().size;
  const line = (r) => {
    const up = r.t.level.startsWith('up');
    const advice = r.label === 'yours'
      ? (up ? 'Good news: your team value goes up.' : 'Only sell early if you were going to sell anyway.')
      : (up ? 'If you\'re buying, doing it before the change saves £0.1m.' : 'If you\'re buying, waiting may save £0.1m.');
    return `<li>${up ? '💹' : '📉'} <button class="link plink" data-player="${r.p.id}"><b>${esc(r.p.web_name)}</b></button>
      <span class="muted">(${esc(r.label)}, ${price(r.p.now_cost)})</span>: ${esc(TREND_TEXT[r.t.level])} (${r.t.netText} net). <span class="muted">${advice}</span></li>`;
  };
  return `<section class="card">
    <h2>Price changes${next ? ` <span class="muted small">next: ${esc(ukDateTime(next.toISOString()))}${countdown(next.toISOString()) ? `, in ${countdown(next.toISOString())}` : ''}</span>` : ''}</h2>
    ${rows.length ? `<ul class="small">${rows.map(line).join('')}</ul>` : '<p class="small">None of your players, suggested buys or watchlist players look close to a price change.</p>'}
    <p class="muted small">Covers your squad, suggested buys, players in your own transfer plan and your ★ watchlist${watchCount ? ` (${watchCount})` : ''}.
      Add players to the watchlist from their profile (tap any name). FPL's exact price rule is secret, so this is a rough guide.</p>
  </section>`;
}

function leaguesCard(ctx) {
  const leagues = ctx.rivals?.leagues || [];
  if (!leagues.length) return '';
  const lines = leagues.map((l) => {
    const me = l.entries.find((e) => e.me);
    if (!me) return '';
    const first = l.entries[0];
    const second = l.entries.find((e) => e.rank === 2);
    const gap = me.rank === 1
      ? (second ? `${me.total - second.total} pts clear` : 'top')
      : `${first.total - me.total} pts behind 1st`;
    return `<li><b>${esc(l.name.trim())}</b>: ${me.rank}${['th', 'st', 'nd', 'rd'][me.rank % 100 > 10 && me.rank % 100 < 14 ? 0 : me.rank % 10] || 'th'} of ${l.size}, ${gap}</li>`;
  }).join('');
  return `<section class="card"><h2>Your leagues</h2><ul class="small">${lines}</ul>
    <p class="muted small">${tabLink('rivals', 'Rivals')}: who owns what, and your differentials. To aim advice at winning one league, use "Advice for" on the Lineup or Transfers tab.</p></section>`;
}

// Your season so far: points against the average, and overall rank, week by week.
function seasonCard(ctx) {
  const h = (ctx.team?.history || []).slice().sort((a, b) => a.event - b.event);
  if (h.length < 2) return '';
  const avgOf = new Map(ctx.bootstrap.events.map((e) => [e.id, e.average_entry_score]));
  const xs = h.map((r) => r.event);
  const mine = h.map((r) => r.points - (r.event_transfers_cost || 0));
  const avg = h.map((r) => avgOf.get(r.event) ?? null);
  const ranks = h.map((r) => r.overall_rank);
  const last = h[h.length - 1];
  const beat = mine.filter((v, i) => avg[i] != null && v > avg[i]).length;
  const best = h.reduce((a, r) => (r.points > a.points ? r : a), h[0]);
  const bench = h.reduce((a, r) => a + (r.points_on_bench || 0), 0);
  const hits = h.reduce((a, r) => a + (r.event_transfers_cost || 0), 0);
  const total = ctx.bootstrap.total_players;
  const topPct = total ? Math.max(0.1, (last.overall_rank / total) * 100) : null;
  const rows = h.map((r, i) => `<tr><td>GW${r.event}</td><td class="num">${mine[i]}</td><td class="num">${avg[i] ?? '–'}</td><td class="num">${r.overall_rank?.toLocaleString('en-GB') ?? '–'}</td></tr>`).join('');
  return `<section class="card viz-root">
    <h2>Your season</h2>
    <div class="stats-grid">
      <div><span>Total points</span><b>${last.total_points}</b></div>
      <div><span>Overall rank</span><b>${last.overall_rank?.toLocaleString('en-GB')}</b></div>
      ${topPct ? `<div><span>That's the top</span><b>${topPct < 1 ? topPct.toFixed(1) : Math.round(topPct)}%</b></div>` : ''}
    </div>
    <h3 class="small">Points each gameweek (after hits)</h3>
    ${lineChart({ id: 'pts', xs, series: [{ name: 'You', values: mine, cls: 's1' }, { name: 'Average', values: avg, cls: 'ref', dashed: true }], label: 'Your points each gameweek compared with the average manager' })}
    <h3 class="small">Overall rank (higher up = better)</h3>
    ${lineChart({ id: 'rank', xs, series: [{ name: 'Rank', values: ranks, cls: 's1' }], invert: true, log: true, fmt: compactNumber, label: 'Your overall rank each gameweek' })}
    <ul class="small">
      <li>You beat the average in <b>${beat} of ${h.length}</b> gameweeks. Best: <b>${best.points}</b> in GW${best.event}.</li>
      <li>Points left on your bench: <b>${bench}</b> (the lineup advice aims to keep this low).</li>
      <li>Points spent on hits: <b>${hits}</b>.</li>
    </ul>
    <details><summary>Show as a table</summary>
      <div class="grid-wrap"><table class="mini wide"><thead><tr><th>GW</th><th class="num">You</th><th class="num">Average</th><th class="num">Overall rank</th></tr></thead><tbody>${rows}</tbody></table></div>
    </details>
  </section>`;
}

// While a gameweek is being played: your points so far, from the latest data
// download (hourly near deadlines, otherwise every few hours — not minute by minute).
export function liveScore(ctx) {
  const ev = ctx.currentEvent;
  const t = ctx.team;
  if (!ev || !t || t.picks_event !== ev.id || !ctx.recent?.gameweeks?.includes(ev.id)) return null;
  const F = Object.fromEntries(ctx.recent.fields.map((f, i) => [f, i]));
  const finishedTeams = new Set();
  const teamGames = new Map();
  for (const f of ctx.fixtures.filter((x) => x.event === ev.id)) {
    for (const team of [f.team_h, f.team_a]) {
      const g = teamGames.get(team) || { total: 0, done: 0 };
      g.total++; if (f.finished) g.done++;
      teamGames.set(team, g);
    }
  }
  for (const [team, g] of teamGames) if (g.total === g.done) finishedTeams.add(team);
  let points = 0;
  let toPlay = 0;
  const rows = [];
  for (const pk of t.picks) {
    const p = ctx.playersById.get(pk.element);
    const r = (ctx.recent.players[pk.element] || []).find((x) => x[F.gw] === ev.id);
    const pts = r ? r[F.points] : 0;
    const mins = r ? r[F.minutes] : 0;
    if (pk.multiplier > 0) {
      points += pts * pk.multiplier;
      if (p && teamGames.has(p.team) && !finishedTeams.has(p.team)) toPlay++;
    }
    rows.push({ id: pk.element, name: p?.web_name ?? '?', pts, mins, mult: pk.multiplier, starting: pk.position <= 11 });
  }
  const hits = t.entry_history?.event_transfers_cost || 0;
  return { gw: ev.id, points: points - hits, hits, toPlay, rows, average: ev.average_entry_score, finished: ev.finished };
}

function liveCard(ctx) {
  const l = liveScore(ctx);
  if (!l || l.finished) return '';
  const top = l.rows.filter((r) => r.mult > 0).sort((a, b) => b.pts * b.mult - a.pts * a.mult).slice(0, 4)
    .map((r) => `${esc(r.name)} ${r.pts * r.mult}${r.mult > 1 ? ' (C)' : ''}`).join(', ');
  return `<section class="card">
    <h2>GW${l.gw} so far</h2>
    <div class="stats-grid">
      <div><span>Your points</span><b>${l.points}</b></div>
      ${l.average ? `<div><span>Average</span><b>${l.average}</b></div>` : ''}
      <div><span>Players still to play</span><b>${l.toPlay}</b></div>
    </div>
    <p class="small">Top scorers: ${top || '–'}${l.hits ? `. Includes −${l.hits} for hits` : ''}.</p>
    <p class="muted small">From the last data update (${timeAgo(ctx.meta.updatedAt)}), not live minute by minute. Bonus points are added after each match, and automatic substitutions aren't included.</p>
  </section>`;
}

// Between the deadline passing and the next data update, there's nothing to do yet.
function deadlinePassedCard(ctx, my) {
  const ev = ctx.nextEvent;
  const done = my.made.map((m) => `${esc(ctx.playersById.get(m.out)?.web_name)} → ${esc(ctx.playersById.get(m.in)?.web_name)}`);
  return `<section class="card this-week">
    <h2>The GW${ev.id} deadline has passed</h2>
    <p>Nothing more to do for GW${ev.id}. ${done.length ? `You told the site you made: ${done.join(', ')}. ` : ''}Your new squad becomes public now,
      and the site will pick it up at the next data update (usually within the hour). Then this page shows your GW${ev.id + 1} plan.</p>
  </section>`;
}

function howCard(ctx) {
  const next = nextRefresh(ctx);
  const nextText = next ? `next due about <b>${ukDateTime(next.toISOString())}</b>` : 'next update due soon';
  return `<section class="card">
    <h2>How this site works</h2>
    <p class="small">Data last downloaded from FPL <b>${timeAgo(ctx.meta.updatedAt)}</b>; ${nextText} (GitHub can run it up to about half an hour late).</p>
    <details><summary>When the data updates</summary>
      <ul class="small">
        <li>Every 6 hours normally.</li>
        <li>Every hour in the 24 hours before a deadline, to catch injury news.</li>
        <li>Just after each deadline: that's when your new squad and transfers become public, and the site picks them up by itself.</li>
        <li>After FPL's overnight price changes.</li>
      </ul>
      <p class="muted small">Between updates, the site uses what you tell it (the "I've made these" button, or the Transfers tab's "Your numbers"). That's saved in this browser only.</p>
    </details>
    <details><summary>Your weekly routine</summary>
      <ol class="small">
        <li>About a day before the deadline (a reminder issue also appears on GitHub then), open this page.</li>
        <li>Make the transfers in the FPL app, then tap "I've made these transfers".</li>
        <li>Set your captain, vice-captain and bench order as shown.</li>
        <li>Play a chip if it says so.</li>
        <li>A few hours before the deadline, check again for late injury news.</li>
      </ol>
    </details>
    <details><summary>What the other tabs are for</summary>
      <ul class="small">
        <li><b>Squad:</b> your 15 players, prices, form, fixtures and injury news.</li>
        <li><b>Fixtures:</b> who plays whom up to the end of the season, and which teams to target when.</li>
        <li><b>Lineup:</b> best XI, bench order and captain, with each player's points worked out.</li>
        <li><b>Transfers:</b> the options compared, and where to correct free transfers, bank and selling prices.</li>
        <li><b>Chips:</b> the season chip plan and when each chip is worth most.</li>
        <li><b>Rivals:</b> your mini-leagues, rivals' captains, chips and differentials.</li>
      </ul>
    </details>
  </section>`;
}

function render(ctx) {
  const my = mySquad(ctx);
  let a;
  try {
    a = weeklyAdvice(ctx, ctx.W, {
      squad: my.squad, ft: my.ft, bank: my.bank, sellPrices: my.sellPrices,
      proj: chipProjection(ctx).proj, aheadWeeks: AHEAD_WEEKS,
    });
  } catch (err) {
    return `<section class="card"><h2>Something went wrong</h2><p>${esc(err.message)}</p></section>`;
  }
  shown = a;
  if (!a) return reviewCard(ctx) + howCard(ctx);
  if (new Date(ctx.nextEvent.deadline_time) <= new Date()) {
    return deadlinePassedCard(ctx, my) + reviewCard(ctx) + teamCard(ctx, my, { ...a, transfers: { ...a.transfers, moves: [] } }) + leaguesCard(ctx) + reportCard(ctx) + recentWeeksCard(ctx) + seasonCard(ctx) + howCard(ctx);
  }
  return whatsNewCard(ctx, my, a) + newsCard(ctx, { compact: true }) + reviewCard(ctx) + stepsCard(ctx, my, a) + teamNewsCard(ctx, my, a) + teamCard(ctx, my, a) + ratingCard(ctx, my) + rotationCard(ctx, my) + priceCard(ctx, my, a) + aheadCard(ctx, a) + chipsCard(a) + leaguesCard(ctx) + reportCard(ctx) + recentWeeksCard(ctx) + seasonCard(ctx) + howCard(ctx);
}

function bind(root, ctx, rerender) {
  // "On this page" shortcuts: one button per card, to jump down a long page on a phone.
  const cards = [...root.querySelectorAll(':scope > section')].filter((sec) => sec.querySelector('h2'));
  if (cards.length > 4) {
    const short = (h) => {
      const t = [...h.childNodes].filter((n) => n.nodeType === 3 || !n.classList?.contains('muted')).map((n) => n.textContent).join('').trim();
      return t.replace(/^Before the (GW\d+) deadline$/, '$1 to-do').replace(/^Your team for .*/, 'Your team').replace(/^Team news for your players.*/, 'Team news').replace(/^Busy weeks: rotation watch$/, 'Rotation watch').replace(/^The plan for the next few weeks$/, 'Plan ahead').replace(/^How did the (GW\d+) predictions do\?$/, '$1 predictions').slice(0, 28);
    };
    const nav = document.createElement('nav');
    nav.className = 'jump';
    nav.setAttribute('aria-label', 'On this page');
    cards.forEach((sec, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = short(sec.querySelector('h2'));
      b.addEventListener('click', () => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      nav.append(b);
      sec.style.scrollMarginTop = '8px';
      if (i === 0) sec.before(nav);
    });
  }
  root.querySelector('[data-act="calendar"]')?.addEventListener('click', () => {
    const ics = buildIcs(ctx.bootstrap.events, { siteUrl: location.origin + location.pathname, season: ctx.season });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: 'fpl-deadlines.ics' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
  bindCharts(root);
  root.querySelectorAll('[data-team]').forEach((b) => b.addEventListener('click', () => {
    teamView = b.dataset.team;
    rerender();
  }));
  root.querySelector('[data-act="made-all"]')?.addEventListener('click', () => {
    const s = loadSettings(ctx.nextEvent?.id);
    s.made = [...(s.made || []), ...shown.transfers.moves.map((m) => ({ out: m.out, in: m.in }))];
    saveSettings(s);
    teamView = 'now';
    rerender();
  });
  root.querySelector('[data-act="undo-made"]')?.addEventListener('click', () => {
    const s = loadSettings(ctx.nextEvent?.id);
    s.made = [];
    saveSettings(s);
    rerender();
  });
}

export const homeView = { render, bind };
