// Team rating: how many points your squad is expected to score over the next few
// gameweeks, compared with the best squad the same money could buy. Also finds your
// weakest spots: the players with the biggest upgrade available for what you'd get
// selling them plus what's in the bank.

import { bestSquad } from './optimise.js';
import { pickLineup } from './lineup.js';

/** Expected points from the best XI each week, with the captain counted twice. */
export function squadPoints(squad, proj, gws) {
  let total = 0;
  for (const g of gws) {
    const items = squad.map((p) => ({ id: p.id, position: p.position, team: p.team, xp: proj.get(p.id)?.gws[g]?.xp ?? 0 }));
    const { starters } = pickLineup(items);
    const cap = Math.max(...starters.map((s) => s.xp));
    total += starters.reduce((a, s) => a + s.xp, 0) + cap;
  }
  return total;
}

/**
 * @returns {{ mine, best, score, budget, bestSquad, upgrades: {out, in, gain}[] }}
 * score is 0–100: your expected points as a share of the best possible.
 */
export function rateTeam({ squad, bank, sellPrices, players, proj, gws, rules, W }) {
  const sum = (p) => gws.reduce((a, g) => a + (proj.get(p.id)?.gws[g]?.xp ?? 0), 0);
  const sell = (p) => sellPrices.get(p.id) ?? p.now_cost;
  const budget = squad.reduce((a, p) => a + sell(p), 0) + bank;
  const pool = players.filter((p) => p.can_select !== false && !p.removed && p.status !== 'u');
  const best = bestSquad(pool, sum, budget, { teamLimit: rules?.team_limit ?? 3, benchWeight: W.benchWeight });
  const mine = squadPoints(squad, proj, gws);
  const bestPts = squadPoints([...best.xi, ...best.bench], proj, gws);

  // Single upgrades you could afford now, keeping to the 3-per-club rule.
  const owned = new Set(squad.map((p) => p.id));
  const clubCount = new Map();
  for (const p of squad) clubCount.set(p.team, (clubCount.get(p.team) || 0) + 1);
  const upgrades = [];
  for (const out of squad) {
    const money = sell(out) + bank;
    let top = null;
    for (const p of pool) {
      if (p.position !== out.position || owned.has(p.id) || p.now_cost > money) continue;
      if (p.team !== out.team && (clubCount.get(p.team) || 0) >= (rules?.team_limit ?? 3)) continue;
      const v = sum(p);
      if (!top || v > top.v) top = { p, v };
    }
    if (top) upgrades.push({ out, in: top.p, gain: top.v - sum(out) });
  }
  upgrades.sort((a, b) => b.gain - a.gain);
  const seen = new Set(); // suggest each replacement once
  const unique = upgrades.filter((u) => !seen.has(u.in.id) && seen.add(u.in.id));
  return {
    mine, best: Math.max(bestPts, mine), budget, bestSquad: best,
    score: Math.round((100 * mine) / Math.max(bestPts, mine, 1)),
    upgrades: unique.filter((u) => u.gain > 0.5).slice(0, 3),
  };
}
