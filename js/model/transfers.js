// Transfer suggestions: who to sell, who to buy, and whether to roll instead.
//
// How it decides:
//  - A squad's score for a gameweek = best XI's expected points + captain's
//    points again (he scores double) + a small share of the bench's points.
//  - A transfer's gain = new squad's score − old squad's score, added up over
//    the next gameweeks. Later gameweeks count a little less (they're less certain).
//  - Each transfer beyond your free ones costs a points hit.
//  - Saving (rolling) a free transfer has a value too: more flexibility next week.
//    That value is zero once you already hold the maximum, because then it's "use it or lose it".

import { pickLineup, pickCaptains } from './lineup.js';

const gwPlayChance = (g) => (!g || !g.fixtures.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));

/** Score of a 15-player squad (list of player objects) in one gameweek. */
export function squadScore(players, proj, gw, W) {
  const items = players.map((p) => {
    const g = proj.get(p.id)?.gws[gw];
    return { id: p.id, position: p.position, xp: g?.xp ?? 0, pPlay: gwPlayChance(g) };
  });
  const lu = pickLineup(items);
  const cap = pickCaptains(lu.starters, W.captainRiskAversion).captain;
  const bench = lu.bench.reduce((a, p) => a + p.xp, 0);
  return lu.total + cap.xp + W.benchWeight * bench;
}

/** True if no club has more than `limit` players. */
export function clubLimitOk(players, limit = 3) {
  const count = new Map();
  for (const p of players) {
    const n = (count.get(p.team) || 0) + 1;
    if (n > limit) return false;
    count.set(p.team, n);
  }
  return true;
}

/** Can you afford these moves? Prices in tenths of £1m. */
export function affordable(bank, moves, sellPrices) {
  const freed = moves.reduce((a, m) => a + sellPrices.get(m.out.id), 0);
  const spent = moves.reduce((a, m) => a + m.in.now_cost, 0);
  return bank + freed - spent >= 0;
}

/** Banked free transfers next week after making `n` transfers now. */
export function freeTransfersNextWeek(ft, n, maxFt) {
  return Math.min(maxFt, Math.max(0, ft - n) + 1);
}

/** Points hits for making `n` transfers with `ft` free. */
export const hitsFor = (n, ft) => Math.max(0, n - ft);

const canBuy = (p) => p.can_select && !p.removed && p.status !== 'u' && p.status !== 'n';

/**
 * @param {object} a
 * @param {Array}  a.squad       15 player objects you own
 * @param {number} a.bank        money in the bank (tenths of £1m)
 * @param {number} a.ft          free transfers available
 * @param {Map}    a.sellPrices  playerId → selling price
 * @param {Array}  a.players     every player
 * @param {Map}    a.proj        projections (from projectAll)
 * @param {number[]} a.gws       gameweeks to look at, in order (the first is next GW)
 * @param {object} a.W           weights
 * @param {object} a.rules       { team_limit, maxFt }
 */
export function suggestTransfers({ squad, bank, ft, sellPrices, players, proj, gws, W, rules }) {
  const limit = rules.team_limit ?? 3;
  const maxFt = rules.maxFt ?? 5;
  const horizon = gws.slice(0, W.decisionHorizon);
  const discount = horizon.map((_, i) => Math.pow(W.futureDiscount, i));
  const xpOf = (p, gw) => proj.get(p.id)?.gws[gw]?.xp ?? 0;

  // Baseline: your squad's score each gameweek if you change nothing.
  const base = gws.map((gw) => squadScore(squad, proj, gw, W));

  const evaluate = (moves) => {
    const outIds = new Set(moves.map((m) => m.out.id));
    const next = squad.filter((p) => !outIds.has(p.id)).concat(moves.map((m) => m.in));
    if (!clubLimitOk(next, limit)) return null;
    const perGw = gws.map((gw, i) => squadScore(next, proj, gw, W) - base[i]);
    const cum = (n) => perGw.slice(0, n).reduce((a, b) => a + b, 0);
    const weighted = horizon.reduce((a, _, i) => a + perGw[i] * discount[i], 0);
    return { moves, perGw, gain1: cum(1), gain3: cum(3), gain6: cum(6), weighted };
  };

  // Step 1: for each player you could sell, shortlist likely replacements by their
  // own expected points (quick), allowing a little over budget so that pairs of
  // moves (sell one cheaply to fund another) can still be found.
  const owned = new Set(squad.map((p) => p.id));
  const pool = players.filter((p) => !owned.has(p.id) && canBuy(p));
  const rawValue = (p) => horizon.reduce((a, gw, i) => a + xpOf(p, gw) * discount[i], 0);
  const raw = new Map(pool.map((p) => [p.id, rawValue(p)]));
  const SLACK = 30; // £3.0m

  const candidates = [];
  for (const out of squad) {
    const sell = sellPrices.get(out.id);
    const outRaw = rawValue(out);
    const options = pool
      .filter((p) => p.position === out.position && p.now_cost <= bank + sell + SLACK)
      .sort((a, b) => raw.get(b.id) - raw.get(a.id));
    const best = options.slice(0, W.shortlistPerPlayer);
    // Cheaper players who'd do nearly as well: useful to fund an upgrade elsewhere.
    const cheap = options
      .filter((p) => p.now_cost < sell && raw.get(p.id) >= outRaw - 1)
      .sort((a, b) => a.now_cost - b.now_cost)
      .slice(0, 3);
    for (const inP of new Set([...best, ...cheap])) candidates.push({ out, in: inP });
  }

  // Step 2: score each single move properly (lineups re-picked every gameweek).
  const singles = [];
  for (const m of candidates) {
    const r = evaluate([m]);
    if (r) singles.push({ ...r, affordable: affordable(bank, [m], sellPrices) });
  }
  singles.sort((a, b) => b.weighted - a.weighted);

  // Step 3: pairs of moves from the best singles (including ones that only work together).
  const top = singles.slice(0, W.pairPoolSize);
  const doubles = [];
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const a = top[i].moves[0];
      const b = top[j].moves[0];
      if (a.out.id === b.out.id || a.in.id === b.in.id) continue;
      if (!affordable(bank, [a, b], sellPrices)) continue;
      const r = evaluate([a, b]);
      if (r) doubles.push(r);
    }
  }
  doubles.sort((a, b) => b.weighted - a.weighted);

  const bestSingle = singles.find((s) => s.affordable) || null;
  const bestDouble = doubles[0] || null;

  // Step 4: compare rolling, one move and two moves, including hits and the
  // value of free transfers saved for next week.
  const option = (n, r) => {
    const hits = hitsFor(n, ft);
    const banked = freeTransfersNextWeek(ft, n, maxFt);
    const rollBonus = W.savedTransferValue * banked;
    return {
      n, result: r, hits, hitCost: hits * W.hitCost, bankedNextWeek: banked,
      net: (r ? r.weighted : 0) - hits * W.hitCost + rollBonus,
      gainAfterHits: (r ? r.weighted : 0) - hits * W.hitCost,
    };
  };
  const options = [option(0, null)];
  if (bestSingle) options.push(option(1, bestSingle));
  if (bestDouble) options.push(option(2, bestDouble));
  const choice = options.slice().sort((a, b) => b.net - a.net)[0];

  return { base, singles: singles.filter((s) => s.affordable), doubles, options, choice, ft, maxFt };
}
