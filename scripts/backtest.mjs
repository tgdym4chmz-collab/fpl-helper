#!/usr/bin/env node
// Checks how accurate the expected points model is, by going back in time.
//
// For each finished gameweek, it rebuilds the data as it stood before that
// deadline (season totals, recent form, results so far), asks the model for
// predictions, and compares them with the points players actually scored.
// Two simple rules of thumb are scored the same way, to see if the model adds value:
//   - "Points per game": average points per appearance so far
//   - "Recent form": average points over the last 4 gameweeks
//
// Prices, clubs, ownership and transfers are the real ones from before each deadline.
// Limitation: old injury flags aren't available, so everyone is treated as fit.
// That hurts the model and the rules of thumb equally, and the "played" results
// (players who got on the pitch) show accuracy once availability is known.
//
//   node scripts/backtest.mjs                 report for this season
//   node scripts/backtest.mjs --from 6        start from GW6
//   node scripts/backtest.mjs --json out.json also save the numbers
//   node scripts/backtest.mjs --tune          also try other settings for the main weights
//   node scripts/backtest.mjs --combo         try a few combinations of the most promising settings

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WEIGHTS } from '../config/weights.js';
import { buildModel, projectPlayer } from '../js/model/xp.js';
import { RECENT_FIELDS } from './lib/transform.mjs';
import { pickLineup, pickCaptains } from '../js/model/lineup.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache');
const API = 'https://fantasy.premierleague.com/api';
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };

async function cached(endpoint, version = '') {
  const file = path.join(CACHE, endpoint.replace(/\//g, '_') + version + '.json');
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { /* not cached yet */ }
  const res = await fetch(`${API}/${endpoint}`, { headers: { 'User-Agent': 'fpl-helper (personal use)' } });
  if (!res.ok) throw new Error(`${endpoint}: HTTP ${res.status}`);
  const json = await res.json();
  await writeFile(file, JSON.stringify(json));
  return json;
}

const num = (v) => (v == null ? 0 : Number(v));

/** Season-to-date totals and recent rows for every player, using only gameweeks before `gw`. */
function stateBefore(gw, liveByGw, players) {
  const totals = new Map(players.map((p) => [p.id, {
    minutes: 0, starts: 0, goals_scored: 0, expected_goals: 0, expected_assists: 0, defensive_contribution: 0,
    bonus: 0, saves: 0, yellow_cards: 0, red_cards: 0, expected_goals_conceded: 0, points: 0, apps: 0,
  }]));
  const recentGws = [];
  for (let g = Math.max(1, gw - 6); g < gw; g++) recentGws.push(g);
  const recentPlayers = {};
  for (let g = 1; g < gw; g++) {
    for (const el of liveByGw.get(g)?.elements || []) {
      const t = totals.get(el.id);
      const s = el.stats;
      if (!t || !s) continue;
      t.minutes += s.minutes; t.starts += s.starts || 0; t.goals_scored += s.goals_scored || 0;
      t.expected_goals += num(s.expected_goals); t.expected_assists += num(s.expected_assists);
      t.defensive_contribution += s.defensive_contribution || 0; t.bonus += s.bonus;
      t.saves += s.saves; t.yellow_cards += s.yellow_cards; t.red_cards += s.red_cards;
      t.expected_goals_conceded += num(s.expected_goals_conceded);
      t.points += s.total_points; if (s.minutes > 0) t.apps++;
      if (recentGws.includes(g) && s.minutes > 0) {
        (recentPlayers[el.id] ||= []).push([g, s.minutes, s.starts || 0, s.total_points, num(s.expected_goals),
          num(s.expected_assists), num(s.expected_goals_conceded), s.defensive_contribution || 0, s.bps, s.bonus, (el.explain || []).length]);
      }
    }
  }
  return { totals, recent: { gameweeks: recentGws, fields: RECENT_FIELDS, players: recentPlayers } };
}

function actualPoints(liveByGw, gw) {
  const pts = new Map();
  const mins = new Map();
  for (const el of liveByGw.get(gw)?.elements || []) {
    pts.set(el.id, el.stats.total_points);
    mins.set(el.id, el.stats.minutes);
  }
  return { pts, mins };
}

function stats(pairs) {
  const n = pairs.length;
  if (!n) return { n: 0 };
  const mae = pairs.reduce((a, [p, y]) => a + Math.abs(p - y), 0) / n;
  const mp = pairs.reduce((a, [p]) => a + p, 0) / n;
  const my = pairs.reduce((a, [, y]) => a + y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [p, y] of pairs) { sxy += (p - mp) * (y - my); sxx += (p - mp) ** 2; syy += (y - my) ** 2; }
  return { n, mae, corr: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, meanPred: mp, meanActual: my };
}

/** A player's figures as they stood at a gameweek's deadline. Unknown ownership is left out, never guessed. */
function atDeadline(rows, gw, managers) {
  let r = rows?.get(gw);
  for (let g = gw - 1; !r && g > 0; g--) r = rows?.get(g) && { ...rows.get(g), in: 0, out: 0 };
  if (!r) return { selected_by_percent: null, transfers_in_event: 0, transfers_out_event: 0 };
  return { now_cost: r.now_cost, team: r.team, selected_by_percent: (100 * r.owners) / managers, transfers_in_event: r.in, transfers_out_event: r.out };
}

/** Each regular player's real price, club, ownership and transfers before every deadline. */
async function loadHistory(players, fixturesAll, lastGw) {
  const byFixture = new Map(fixturesAll.map((f) => [f.id, f]));
  const history = new Map();
  const queue = players.filter((p) => p.minutes >= 270);
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      try {
        const { history: rows } = await cached(`element-summary/${p.id}/`, `gw${lastGw}`);
        const m = new Map();
        for (const r of rows) {
          const f = byFixture.get(r.fixture);
          m.set(r.round, { now_cost: r.value, team: f ? (r.was_home ? f.team_h : f.team_a) : p.team, owners: r.selected, in: r.transfers_in, out: r.transfers_out });
        }
        history.set(p.id, m);
      } catch { /* this player is left out below */ }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return history;
}

async function run(W, { history, managers, bootstrap, fixturesAll, liveByGw, fromGw, lastGw, team, picksByGw, quiet }) {
  const results = { byPos: {}, highByPos: {}, highPlayedByPos: {}, model: [], ppg: [], form: [], modelPlayed: [], ppgPlayed: [], formPlayed: [], top: { model: [], ppg: [], form: [] }, buckets: {}, captain: [] };
  for (let gw = fromGw; gw <= lastGw; gw++) {
    const { totals, recent } = stateBefore(gw, liveByGw, bootstrap.players);
    // Players as they stood before the deadline: everyone treated as available.
    const players = bootstrap.players.map((p) => ({
      ...p, ...totals.get(p.id), ...atDeadline(history.get(p.id), gw, managers.get(gw)), status: 'a', news: '', chance_of_playing_next_round: null, removed: false,
    }));
    const fixtures = fixturesAll.map((f) => (f.event != null && f.event < gw ? f : { ...f, finished: false, started: false, team_h_score: null, team_a_score: null }));
    const model = buildModel({ bootstrap: { ...bootstrap, players, total_players: managers.get(gw) }, fixtures, recent }, W);
    const { pts, mins } = actualPoints(liveByGw, gw);

    const rows = [];
    for (const p of players) {
      if (p.minutes < 270 || !history.get(p.id)?.has(gw)) continue; // judge on regular players with a match and real figures
      const xp = projectPlayer(model, p, gw, gw).gws[gw].xp;
      const t = totals.get(p.id);
      const ppg = t.apps ? t.points / t.apps : 0;
      const formRows = (recent.players[p.id] || []).filter((r) => r[0] >= gw - 4);
      const form = formRows.reduce((a, r) => a + r[3], 0) / 4;
      const actual = pts.get(p.id) ?? 0;
      rows.push({ p, xp, ppg, form, actual, played: (mins.get(p.id) ?? 0) > 0 });
    }
    for (const r of rows) {
      results.model.push([r.xp, r.actual]); results.ppg.push([r.ppg, r.actual]); results.form.push([r.form, r.actual]);
      if (r.played) { results.modelPlayed.push([r.xp, r.actual]); results.ppgPlayed.push([r.ppg, r.actual]); results.formPlayed.push([r.form, r.actual]); }
      (results.byPos[r.p.position] ||= []).push([r.xp, r.actual]);
      if (r.xp >= 4.5) (results.highByPos[r.p.position] ||= []).push([r.xp, r.actual]);
      if (r.xp >= 4.5 && r.played) (results.highPlayedByPos[r.p.position] ||= []).push([r.xp, r.actual]);
      const b = Math.min(8, Math.floor(r.xp));
      (results.buckets[b] ||= []).push([r.xp, r.actual]);
    }
    // Top 20 picks by each method: how many points did they actually score?
    for (const key of rows.length >= 20 ? ['model', 'ppg', 'form'] : []) {
      const field = key === 'model' ? 'xp' : key;
      const top = rows.slice().sort((a, b) => b[field] - a[field]).slice(0, 20);
      results.top[key].push(top.reduce((a, r) => a + r.actual, 0) / top.length);
    }
    // Captaincy for your own squad that week.
    const picks = picksByGw.get(gw);
    if (picks) {
      const proj = (id) => projectPlayer(model, players.find((p) => p.id === id), gw, gw);
      const items = picks.picks.map((pk) => {
        const pr = proj(pk.element);
        const g = pr.gws[gw];
        return { id: pk.element, position: players.find((p) => p.id === pk.element).position, xp: g.xp, pPlay: g.fixtures.length ? 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1) : 0 };
      });
      const lu = pickLineup(items);
      const cap = pickCaptains(lu.starters).captain;
      const yours = picks.picks.find((pk) => pk.is_captain)?.element;
      const startersActual = picks.picks.filter((pk) => pk.position <= 11).map((pk) => pts.get(pk.element) ?? 0);
      results.captain.push({
        gw, modelCap: cap.id, modelPts: pts.get(cap.id) ?? 0, yourCap: yours, yourPts: pts.get(yours) ?? 0,
        bestPts: Math.max(...startersActual), chip: picks.active_chip,
      });
    }
  }
  return results;
}

function report(res, W, names, fromGw, lastGw) {
  const s = (k) => stats(res[k]);
  const line = (label, st) => `| ${label} | ${st.mae.toFixed(2)} | ${st.corr.toFixed(3)} | ${st.meanPred.toFixed(2)} | ${st.meanActual.toFixed(2)} |`;
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const L = [];
  L.push(`## Model accuracy: GW${fromGw}–${lastGw} (${res.model.length} player-gameweeks)`, '');
  L.push('**All regular players** (270+ minutes so far, everyone treated as fit):', '');
  L.push('| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |', '|---|---|---|---|---|');
  L.push(line('**xP model**', s('model')), line('Points per game', s('ppg')), line('Recent form (last 4)', s('form')), '');
  L.push('**Only players who got on the pitch** (as if availability were known):', '');
  L.push('| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |', '|---|---|---|---|---|');
  L.push(line('**xP model**', s('modelPlayed')), line('Points per game', s('ppgPlayed')), line('Recent form (last 4)', s('formPlayed')), '');
  L.push('**Picking the top 20 each week:** average actual points of the 20 players each method rated highest:', '');
  L.push(`| xP model | Points per game | Recent form |`, '|---|---|---|');
  L.push(`| ${avg(res.top.model).toFixed(2)} | ${avg(res.top.ppg).toFixed(2)} | ${avg(res.top.form).toFixed(2)} |`, '');
  L.push('**Calibration:** when the model predicts about X points, what actually happens on average:', '');
  L.push('| Predicted | Players | Avg predicted | Avg actual |', '|---|---|---|---|');
  for (const b of Object.keys(res.buckets).sort((a, b) => a - b)) {
    const st = stats(res.buckets[b]);
    if (st.n < 20) continue;
    L.push(`| ${b}${b === '8' ? '+' : `–${Number(b) + 1}`} | ${st.n} | ${st.meanPred.toFixed(2)} | ${st.meanActual.toFixed(2)} |`);
  }
  L.push('', '**By position:** average predicted vs actual (all regulars, and the highest predictions of 4.5+):', '');
  L.push('| Position | Players | Avg predicted | Avg actual | Correlation | 4.5+ predicted: count | avg predicted | avg actual | …of those who played: actual |', '|---|---|---|---|---|---|---|---|---|');
  for (const pos of ['GKP', 'DEF', 'MID', 'FWD']) {
    const a = stats(res.byPos[pos] || []);
    const h = stats(res.highByPos[pos] || []);
    if (!a.n) continue;
    const hp = stats(res.highPlayedByPos[pos] || []);
    L.push(`| ${pos} | ${a.n} | ${a.meanPred.toFixed(2)} | ${a.meanActual.toFixed(2)} | ${a.corr.toFixed(3)} | ${h.n || 0} | ${h.n ? h.meanPred.toFixed(2) : '–'} | ${h.n ? h.meanActual.toFixed(2) : '–'} | ${hp.n ? `${hp.meanActual.toFixed(2)} (${hp.n} of ${h.n})` : '–'} |`);
  }
  if (res.captain.length) {
    L.push('', '**Captain picks for your squad** (points the captain scored, before doubling):', '');
    L.push('| GW | Model\'s captain | Pts | Your captain | Pts | Best starter |', '|---|---|---|---|---|---|');
    for (const c of res.captain) L.push(`| ${c.gw}${c.chip ? ` (${c.chip})` : ''} | ${names(c.modelCap)} | ${c.modelPts} | ${names(c.yourCap)} | ${c.yourPts} | ${c.bestPts} |`);
    const tm = res.captain.reduce((a, c) => a + c.modelPts, 0);
    const ty = res.captain.reduce((a, c) => a + c.yourPts, 0);
    L.push(`| **Total** | | **${tm}** | | **${ty}** | |`);
  }
  return L.join('\n');
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  const bootstrap = JSON.parse(await readFile(path.join(ROOT, 'data/bootstrap.json'), 'utf8'));
  const config = JSON.parse(await readFile(path.join(ROOT, 'config/team.json'), 'utf8'));
  const fixturesAll = JSON.parse(await readFile(path.join(ROOT, 'data/fixtures.json'), 'utf8'));
  const lastGw = bootstrap.events.filter((e) => e.finished).at(-1)?.id;
  const fromGw = Number(arg('--from', 6));
  if (!lastGw || lastGw < fromGw) { console.log('Not enough finished gameweeks yet.'); return; }

  console.log(`Downloading gameweek stats 1–${lastGw} (cached in .cache/ after the first run)...`);
  const liveByGw = new Map();
  for (let gw = 1; gw <= lastGw; gw++) liveByGw.set(gw, await cached(`event/${gw}/live/`));
  const history = await loadHistory(bootstrap.players, fixturesAll, lastGw);
  const events = (await cached('bootstrap-static/', `gw${lastGw}`)).events;
  const managers = new Map(events.map((e) => [e.id, e.ranked_count || bootstrap.total_players]));
  console.log(`Real past prices, clubs and ownership for ${history.size} players.`);
  const picksByGw = new Map();
  if (config.teamId) {
    for (let gw = fromGw; gw <= lastGw; gw++) {
      try { picksByGw.set(gw, await cached(`entry/${config.teamId}/event/${gw}/picks/`)); } catch { /* not played that week */ }
    }
  }
  const byId = new Map(bootstrap.players.map((p) => [p.id, p.web_name]));
  const names = (id) => byId.get(id) ?? '?';
  const ctx = { history, managers, bootstrap, fixturesAll, liveByGw, fromGw, lastGw, picksByGw };

  const res = await run(WEIGHTS, ctx);
  const text = report(res, WEIGHTS, names, fromGw, lastGw);
  console.log('\n' + text);
  const jsonOut = arg('--json');
  if (jsonOut) await writeFile(jsonOut, JSON.stringify({ generated: new Date().toISOString(), fromGw, lastGw, report: text }, null, 2));
  const mdOut = arg('--md');
  if (mdOut) {
    const when = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date());
    await writeFile(mdOut, `# Model accuracy\n\n_Generated ${when} by \`scripts/backtest.mjs\`. Re-run any time; the "Model accuracy" Action also updates this monthly._\n\n${text}\n`);
  }

  if (process.argv.includes('--combo')) {
    console.log('\n## Combinations\n');
    console.log('| Settings | Avg error | Correlation | Top 20 avg | 4.5+ predicted → actual |');
    console.log('|---|---|---|---|---|');
    const combos = [
      {},
      { shrinkMinutes: 900 },
      { shrinkMinutes: 1350 },
      { shrinkMinutes: 1350, recentFormWeight: 0.2 },
      { shrinkMinutes: 1350, attackScale: 0.9 },
      { shrinkMinutes: 1350, teamShrinkMatches: 12 },
      { shrinkMinutes: 1350, attackScale: 0.9, teamShrinkMatches: 12 },
      { shrinkMinutes: 1350, homeAdvantage: 1.2 },
    ];
    for (const c of combos) {
      const r = await run({ ...WEIGHTS, ...c }, { ...ctx, picksByGw: new Map() });
      const st = stats(r.model);
      const top = r.top.model.reduce((a, b) => a + b, 0) / r.top.model.length;
      const high = stats(Object.values(r.highByPos).flat());
      console.log(`| ${Object.entries(c).map(([k, v]) => `${k}=${v}`).join(', ') || 'current'} | ${st.mae.toFixed(3)} | ${st.corr.toFixed(4)} | ${top.toFixed(2)} | ${high.n}: ${high.meanPred.toFixed(2)} → ${high.meanActual.toFixed(2)} |`);
    }
  }

  if (process.argv.includes('--tune')) {
    console.log('\n## Trying other settings (lower error is better)\n');
    console.log('| Setting | Value | Avg error | Correlation | Top 20 avg | 4.5+ predicted → actual |');
    console.log('|---|---|---|---|---|---|');
    const without = (key) => WEIGHTS.startModel.map((c) => ({ ...c, [key]: 0 }));
    const grid = {
      startModel: [null, without('crowd'), WEIGHTS.startModel],
      crowdTrust: [0, 0.5, 1],
      recentFormWeight: [0, 0.2, 0.35, 0.5, 0.7],
      shrinkMinutes: [180, 450, 900, 1350, 1800],
      actualGoalsWeight: [0, 0.3, 0.6],
      homeAdvantage: [1, 1.11, 1.2],
      teamShrinkMatches: [3, 6, 12],
      attackScale: [0.8, 0.9, 1],
    };
    for (const [key, vals] of Object.entries(grid)) {
      for (const v of vals) {
        const r = await run({ ...WEIGHTS, [key]: v }, { ...ctx, picksByGw: new Map() });
        const st = stats(r.model);
        const top = r.top.model.reduce((a, b) => a + b, 0) / r.top.model.length;
        const high = stats(Object.values(r.highByPos).flat());
        const label = key === 'startModel' ? (v === null ? 'old: share of starts' : v === WEIGHTS.startModel ? 'learned' : 'learned, ignoring transfers') : v;
        console.log(`| ${key} | ${label}${v === (WEIGHTS[key] ?? 1) ? ' (current)' : ''} | ${st.mae.toFixed(3)} | ${st.corr.toFixed(4)} | ${top.toFixed(2)} | ${high.n} players: ${high.meanPred.toFixed(2)} → ${high.meanActual.toFixed(2)} |`);
      }
    }
  }
}

main().catch((err) => { console.error('Backtest failed:', err.message); process.exit(1); });
