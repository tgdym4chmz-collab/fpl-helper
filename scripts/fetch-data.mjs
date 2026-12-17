#!/usr/bin/env node
// Downloads data from the public FPL API and saves trimmed JSON files in data/.
//
//   node scripts/fetch-data.mjs            fetch now
//   node scripts/fetch-data.mjs --if-due   only fetch if it's time to (used by the scheduled Action)
//
// No login, password or email is ever used: only public endpoints.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { trimBootstrap, trimFixture, mergeLive, trimTeam, RECENT_FIELDS } from './lib/transform.mjs';
import { isFetchDue } from './lib/schedule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const API = 'https://fantasy.premierleague.com/api';
const RECENT_GWS = 6; // how many finished gameweeks of per-player history to keep

async function getJson(endpoint, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`${API}/${endpoint}`, { headers: { 'User-Agent': 'fpl-helper (personal use)' } });
      if (!res.ok) throw new Error(`${endpoint}: HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

async function readJson(file, fallback = null) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

const save = (name, obj) => writeFile(path.join(DATA, name), JSON.stringify(obj) + '\n');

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

  let team = null;
  if (teamId) {
    console.log(`Downloading team ${teamId}...`);
    const [entry, history, transfers] = await Promise.all([
      getJson(`entry/${teamId}/`), getJson(`entry/${teamId}/history/`), getJson(`entry/${teamId}/transfers/`),
    ]);
    // The latest picks you can see publicly are for the current (most recent) gameweek.
    // Transfers you've made for the NEXT gameweek only become public after its deadline.
    const picksEvent = entry.current_event || current?.id;
    const picks = picksEvent ? await getJson(`entry/${teamId}/event/${picksEvent}/picks/`) : null;
    team = trimTeam({ entry, history, transfers, picks, picksEvent });
  } else {
    console.log('No team ID set in config/team.json, so skipping team data.');
  }

  const meta = {
    updatedAt: new Date().toISOString(),
    teamId: teamId ? Number(teamId) : null,
    currentEvent: current?.id ?? null,
    nextEvent: next?.id ?? null,
    nextDeadline: next?.deadline_time ?? null,
  };

  await save('bootstrap.json', bootstrap);
  await save('fixtures.json', fixtures);
  await save('recent.json', recent);
  if (team) await save('team.json', team);
  await save('meta.json', meta);
  console.log(`Saved. Next deadline: GW${meta.nextEvent} at ${meta.nextDeadline}`);
}

main().catch((err) => {
  console.error('Fetch failed:', err.message);
  process.exit(1);
});
