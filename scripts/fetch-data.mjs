#!/usr/bin/env node
// Downloads data from the public FPL API and saves trimmed JSON files in data/.
//
//   node scripts/fetch-data.mjs            fetch now
//   node scripts/fetch-data.mjs --if-due   only fetch if it's time to (used by the scheduled Action)
//
// No login, password or email is ever used: only public endpoints.

import { readFile, writeFile, mkdir, rm, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { trimBootstrap, trimFixture, mergeLive, trimTeam, RECENT_FIELDS } from './lib/transform.mjs';
import { isFetchDue } from './lib/schedule.mjs';
import { RIVALS, leaguesToFollow, pickRivals, trimStandings, trimManager } from './lib/rivals.mjs';
import { seasonLabel, seasonFileName, isSeasonComplete, seasonPhase, buildArchive } from '../js/model/season.js';
import { buildModel, projectAll } from '../js/model/xp.js';
import { updatePredictions } from './lib/predictions.mjs';
import { updateMyGws } from './lib/mygws.mjs';
import { WEIGHTS } from '../config/weights.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const API = 'https://fantasy.premierleague.com/api';
const RECENT_GWS = 6; // how many finished gameweeks of per-player history to keep

async function getJson(endpoint, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`${API}/${endpoint}`, { headers: { 'User-Agent': 'fpl-helper (personal use)' } });
      if (!res.ok) throw Object.assign(new Error(`${endpoint}: HTTP ${res.status}`), { status: res.status });
      return await res.json();
    } catch (err) {
      if (i >= tries || err.status === 404) throw err; // 404 = doesn't exist, so don't retry
      // FPL sometimes refuses requests for a moment (403), so wait longer each time: 5s, 20s, 45s.
      await new Promise((r) => setTimeout(r, 5000 * i * i));
    }
  }
}

async function readJson(file, fallback = null) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

const save = (name, obj) => writeFile(path.join(DATA, name), JSON.stringify(obj) + '\n');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (file) => access(file).then(() => true, () => false);

async function fetchRivals(team, config, old = null) {
  const leagues = [];
  const wanted = new Map();
  for (const l of leaguesToFollow(team.leagues, config.leagueIds || [])) {
    let data;
    try {
      data = await getJson(`leagues-classic/${l.id}/standings/`);
    } catch (err) {
      console.log(`Skipping league ${l.id}: ${err.message}`); // e.g. deleted, or a new season's league
      continue;
    }
    const listed = (config.leagueIds || []).includes(l.id);
    if (data.standings.has_next && !listed) {
      console.log(`Skipping ${l.name}: more than ${RIVALS.maxLeagueSize} managers (add its id to leagueIds to follow it)`);
      continue;
    }
    const league = trimStandings(data, team.id);
    league.followed = pickRivals(data.standings.results, team.id).map((r) => r.entry);
    for (const e of league.followed) wanted.set(e, true);
    leagues.push(league);
    await pause(150);
  }
  console.log(`Downloading ${wanted.size} rivals' teams...`);
  const managers = {};
  for (const entry of wanted.keys()) {
    try {
      const [picks, history] = await Promise.all([
        getJson(`entry/${entry}/event/${team.picks_event}/picks/`),
        getJson(`entry/${entry}/history/`),
      ]);
      managers[entry] = trimManager(picks, history);
      // Their squad the gameweek before, to show what they changed. Reuse what we
      // already saved where possible, so this rarely needs an extra download.
      const gw = team.picks_event;
      const ids = (m) => m?.picks?.map((p) => p.element);
      let prev = null;
      if (old?.gw === gw - 1 && old.managers?.[entry]) prev = ids(old.managers[entry]);
      else if (old?.gw === gw && old.managers?.[entry]?.prev) prev = old.managers[entry].prev;
      else if (gw > 1) prev = ids(await getJson(`entry/${entry}/event/${gw - 1}/picks/`).catch(() => null));
      if (prev) managers[entry].prev = prev;
    } catch (err) {
      console.log(`  skipped ${entry}: ${err.message}`);
    }
    await pause(150);
  }
  return { updatedAt: new Date().toISOString(), gw: team.picks_event, leagues, managers };
}

async function main() {
  const ifDue = process.argv.includes('--if-due');
  const config = await readJson(path.join(ROOT, 'config/team.json'), {});
  const teamId = process.env.TEAM_ID || config.teamId;
  await mkdir(DATA, { recursive: true });

  if (ifDue) {
    const meta = await readJson(path.join(DATA, 'meta.json'), {});
    const bootstrap = await readJson(path.join(DATA, 'bootstrap.json'), { events: [], rules: {} });
    const decision = isFetchDue({
      now: new Date(),
      lastUpdated: meta.updatedAt,
      deadlines: bootstrap.events.map((e) => e.deadline_time),
      priceChangeTimes: bootstrap.rules.price_change_deadlines,
      kickoffs: (await readJson(path.join(DATA, 'fixtures.json'), [])).map((f) => f.kickoff_time).filter(Boolean),
    });
    console.log(`Fetch due? ${decision.due} (${decision.reason})`);
    if (!decision.due) return;
  }

  console.log('Downloading bootstrap-static and fixtures...');
  const [rawBootstrap, rawFixtures] = await Promise.all([getJson('bootstrap-static/'), getJson('fixtures/')]);
  const bootstrap = trimBootstrap(rawBootstrap);
  const fixtures = rawFixtures.map(trimFixture);

  const current = bootstrap.events.find((e) => e.is_current) || null;
  const next = bootstrap.events.find((e) => e.is_next) || null;

  // Per-player stats for the last few gameweeks that have started (for form and minutes).
  const recentGws = bootstrap.events
    .filter((e) => e.finished || e.is_current)
    .slice(-RECENT_GWS)
    .map((e) => e.id);
  console.log(`Downloading live stats for GWs ${recentGws.join(', ')}...`);
  const live = [];
  for (const gw of recentGws) live.push([gw, await getJson(`event/${gw}/live/`)]);
  const recent = { gameweeks: recentGws, fields: RECENT_FIELDS, players: mergeLive(live) };

  const season = seasonLabel(bootstrap.events);
  const phase = seasonPhase(bootstrap.events);
  console.log(`Season ${season}, phase: ${phase}`);

  // Your team. Team IDs are new every season, so config/team.json says which season
  // its ID is for. If that's an old season, we don't download anything: the same
  // number could now be someone else's team.
  let team = null;
  let teamStatus = 'ok';
  if (!teamId) {
    teamStatus = 'no-id';
    console.log('No team ID set in config/team.json, so skipping team data.');
  } else if (config.season && config.season !== season) {
    teamStatus = 'wrong-season';
    console.log(`config/team.json is for ${config.season} but this is ${season}: update teamId and season.`);
  } else {
    console.log(`Downloading team ${teamId}...`);
    try {
      const [entry, history, transfers] = await Promise.all([
        getJson(`entry/${teamId}/`), getJson(`entry/${teamId}/history/`), getJson(`entry/${teamId}/transfers/`),
      ]);
      // The latest picks you can see publicly are for the current (most recent) gameweek.
      // Transfers you've made for the NEXT gameweek only become public after its deadline.
      // Before your first deadline there are no public picks yet.
      const picksEvent = entry.current_event || null;
      const picks = picksEvent ? await getJson(`entry/${teamId}/event/${picksEvent}/picks/`).catch(() => null) : null;
      // A Free Hit team only lasts a week, so the plan needs the squad from before it. If this
      // fails, the whole run fails and tries again later: better than advice for the wrong team.
      const before = picks?.active_chip === 'freehit' && picksEvent > 1 ? await getJson(`entry/${teamId}/event/${picksEvent - 1}/picks/`) : null;
      team = trimTeam({ entry, history, transfers, picks, before, picksEvent, leagueIds: config.leagueIds || [] });
      if (!team.picks.length) teamStatus = 'no-squad';
    } catch (err) {
      if (err.status !== 404) throw err; // a real problem: fail so it's noticed
      teamStatus = 'not-found';
      console.log(`Team ${teamId} not found on the FPL site. Check teamId in config/team.json.`);
    }
  }
  if (!team) {
    // Don't leave an old season's team lying around: its player ids mean other players now.
    await rm(path.join(DATA, 'team.json'), { force: true });
    await rm(path.join(DATA, 'rivals.json'), { force: true });
  }

  // Mini-league rivals: refreshed after each deadline and every 12 hours.
  if (team?.picks.length) {
    const old = await readJson(path.join(DATA, 'rivals.json'), null);
    const ageHours = old ? (Date.now() - new Date(old.updatedAt)) / 3600e3 : Infinity;
    if (!old || old.gw !== team.picks_event || ageHours >= RIVALS.refreshHours || process.argv.includes('--rivals')) {
      try {
        await save('rivals.json', await fetchRivals(team, config, old));
      } catch (err) {
        console.log(`Rivals not updated: ${err.message}`); // the rest of the data is still saved
      }
    }
  }

  // Keep a record of your picks each gameweek, for gameweek reviews.
  let hasMyGws = false;
  if (team?.picks?.length) {
    const rec = updateMyGws(await readJson(path.join(DATA, 'my-gws.json'), null), { season, team });
    await save('my-gws.json', rec);
    hasMyGws = true;
  } else {
    await rm(path.join(DATA, 'my-gws.json'), { force: true });
  }

  // Save this gameweek's predictions (until its deadline) to check them afterwards.
  let hasPredictions = false;
  try {
    const lastSeason = await readJson(path.join(DATA, 'last-season.json'), null);
    const model = buildModel({ bootstrap, fixtures, recent, lastSeason }, WEIGHTS);
    const proj = next ? projectAll(model, bootstrap.players, next.id, next.id) : new Map();
    const old = await readJson(path.join(DATA, 'predictions.json'), null);
    const rec = updatePredictions(old, { season, gw: next?.id, deadline: next?.deadline_time, proj });
    if (Object.keys(rec.gws).length) { await save('predictions.json', rec); hasPredictions = true; }
  } catch (err) {
    console.log(`Predictions not saved: ${err.message}`); // not essential
  }

  const meta = {
    updatedAt: new Date().toISOString(),
    teamId: teamId ? Number(teamId) : null,
    season,
    phase,
    teamStatus,
    hasLastSeason: await exists(path.join(DATA, 'last-season.json')) || isSeasonComplete(bootstrap.events),
    hasPredictions,
    hasMyGws,
    currentEvent: current?.id ?? null,
    nextEvent: next?.id ?? null,
    nextDeadline: next?.deadline_time ?? null,
  };

  await save('bootstrap.json', bootstrap);
  await save('fixtures.json', fixtures);
  await save('recent.json', recent);
  if (team) await save('team.json', team);
  await save('meta.json', meta);

  // End of season: save a snapshot of everyone's numbers, once, for next season's
  // early weeks (and keep a copy per season in data/seasons/).
  if (isSeasonComplete(bootstrap.events)) {
    const file = path.join(DATA, 'seasons', `${seasonFileName(season)}.json`);
    if (!(await exists(file))) {
      const model = buildModel({ bootstrap, fixtures, recent }, WEIGHTS);
      const archive = buildArchive({ bootstrap, model });
      await mkdir(path.join(DATA, 'seasons'), { recursive: true });
      await writeFile(file, JSON.stringify(archive) + '\n');
      await save('last-season.json', archive);
      console.log(`Season ${season} finished: saved its snapshot to data/seasons/ and data/last-season.json`);
    }
  }
  console.log(meta.nextEvent ? `Saved. Next deadline: GW${meta.nextEvent} at ${meta.nextDeadline}` : 'Saved. No upcoming deadline (season finished).');
}

main().catch((err) => {
  console.error('Fetch failed:', err.message);
  process.exit(1);
});
