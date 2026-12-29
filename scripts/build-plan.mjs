#!/usr/bin/env node
// Works out this week's plan (transfers, chips, captain, next 6 gameweeks) with the
// solver and saves it as data/plan.json, so the site can show it straight away.
// Run after every data download. Uses only the estimates (free transfers, selling
// prices); if you correct those on the site, your browser re-runs the same solver.
//   node scripts/build-plan.mjs

import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import loadHighs from '../vendor/highs/highs.mjs';
import { WEIGHTS as W } from '../config/weights.js';
import { buildModel, projectAll } from '../js/model/xp.js';
import { estimateFreeTransfers, squadPrices, realSquad } from '../js/model/estimates.js';
import { makeGameplan, planKey, starToCover } from '../js/model/gameplan.js';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data');
const read = (f) => readFile(path.join(DATA, f), 'utf8').then(JSON.parse).catch(() => null);

export async function buildPlan({ bootstrap, fixtures, recent, team, rivals, lastSeason, meta, old = null }) {
  const next = bootstrap.events.find((e) => e.is_next);
  if (!next || !team?.picks?.length) return null;
  const byId = new Map(bootstrap.players.map((p) => [p.id, p]));
  const real = realSquad(team); // not a Free Hit team
  const squad = real.picks.map((pk) => byId.get(pk.element)).filter(Boolean);
  if (squad.length !== 15) return null;
  const maxFt = 1 + (bootstrap.rules.max_extra_free_transfers ?? 4);
  const ft = estimateFreeTransfers(team.history, team.chips_used, maxFt, W.hitCost).ft;
  const sellPrices = new Map([...squadPrices(real.picks, team.transfers, team.chips_used, byId)].map(([id, v]) => [id, v.sell]));
  const bank = real.bank;
  const key = planKey({ gw: next.id, squad, bank, ft, sellPrices, updatedAt: meta.updatedAt, W });
  if (old?.key === key) return old;
  const proj = projectAll(buildModel({ bootstrap, fixtures, recent, lastSeason }, W), bootstrap.players, next.id, 38);
  const prefer = old?.gw === next.id ? old.weeks.flatMap((w) => w.moves.map((m) => m.in)) : [];
  const plan = makeGameplan(await loadHighs(), {
    squad, bank, ft, sellPrices, players: bootstrap.players, proj, gw: next.id, W,
    rules: { team_limit: bootstrap.rules.team_limit, maxFt }, chipDefs: bootstrap.chips, chipsUsed: team.chips_used,
    cover: starToCover(rivals, squad, W), force: { prefer },
  });
  return plan && { key, ...plan };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t0 = Date.now();
  const [bootstrap, fixtures, recent, team, rivals, lastSeason, meta, old] = await Promise.all(
    ['bootstrap.json', 'fixtures.json', 'recent.json', 'team.json', 'rivals.json', 'last-season.json', 'meta.json', 'plan.json'].map(read));
  const plan = await buildPlan({ bootstrap, fixtures, recent, team, rivals, lastSeason, meta, old });
  if (!plan) { await rm(path.join(DATA, 'plan.json'), { force: true }); console.log('No plan to make (no deadline or squad).'); } else {
    await writeFile(path.join(DATA, 'plan.json'), `${JSON.stringify(plan)}\n`);
    const n = (id) => bootstrap.players.find((p) => p.id === id)?.web_name;
    console.log(`Plan for GW${plan.gw} in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${plan.points.toFixed(1)} pts over ${plan.gws.length} weeks (${plan.doNothing.toFixed(1)} doing nothing)`);
    for (const o of plan.options) console.log(`  ${o.chosen ? '*' : ' '} ${o.label}${o.cover ? ' + cover' : ''}: ${o.points.toFixed(1)}`);
    if (plan.cover) console.log('  cover:', n(plan.cover.id), JSON.stringify(plan.cover));
    for (const w of plan.weeks) console.log(`  GW${w.gw} ${w.chip || ''} ft${w.ftBefore} hits${w.hits} ${w.xp.toFixed(1)}: ${w.moves.map((m) => `${n(m.out)} → ${n(m.in)}`).join(', ') || 'no transfers'} | C ${n(w.captain)}\n      ${w.starters.map(n).join(', ')} | ${w.bench.map(n).join(', ')}`);
  }
}
