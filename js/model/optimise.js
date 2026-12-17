// Builds the best squad of 15 for a budget, for the Free Hit and Wildcard.
//
// Method (a fast, well-tested shortcut rather than a perfect search):
//  For every legal formation:
//   1. Fill the bench with the cheapest players, so most money goes on the XI.
//   2. Pick the highest-scoring players for the XI, keeping to 3 per club.
//   3. If that's over budget, repeatedly make the downgrade that loses the fewest
//      points for each £ saved, until it fits.
//   4. Then spend any money left on the upgrade that adds the most points.
//  Keep the formation that scores best.

import { formations } from './lineup.js';

export const SQUAD_SHAPE = { GKP: 2, DEF: 5, MID: 5, FWD: 3 };

/**
 * @param {Array} pool        players you could pick
 * @param {Function} valueOf  player → points (for the gameweek, or summed over several)
 * @param {number} budget     total money available (tenths of £1m)
 * @param {object} opts       { teamLimit, benchWeight }
 * @returns {{ xi, bench, cost, value, formation }}
 */
export function bestSquad(pool, valueOf, budget, { teamLimit = 3, benchWeight = 0.1 } = {}) {
  const val = new Map(pool.map((p) => [p.id, valueOf(p)]));
  const byPos = {};
  for (const pos of Object.keys(SQUAD_SHAPE)) {
    byPos[pos] = pool.filter((p) => p.position === pos).sort((a, b) => val.get(b.id) - val.get(a.id));
  }
  const cheapest = {};
  for (const pos of Object.keys(SQUAD_SHAPE)) {
    cheapest[pos] = byPos[pos].slice().sort((a, b) => a.now_cost - b.now_cost || val.get(b.id) - val.get(a.id));
  }

  let best = null;
  for (const f of formations()) {
    const clubs = new Map();
    const chosen = new Set();
    const clubOk = (p, extra = 0) => (clubs.get(p.team) || 0) + 1 - extra <= teamLimit;
    const add = (p) => { chosen.add(p.id); clubs.set(p.team, (clubs.get(p.team) || 0) + 1); };
    const remove = (p) => { chosen.delete(p.id); clubs.set(p.team, clubs.get(p.team) - 1); };

    // 1. Cheapest bench.
    const bench = [];
    for (const pos of Object.keys(SQUAD_SHAPE)) {
      let need = SQUAD_SHAPE[pos] - f[pos];
      for (const p of cheapest[pos]) {
        if (need === 0) break;
        if (!chosen.has(p.id) && clubOk(p)) { add(p); bench.push(p); need--; }
      }
    }
    // 2. Best XI ignoring budget.
    const xi = [];
    for (const pos of Object.keys(SQUAD_SHAPE)) {
      let need = f[pos];
      for (const p of byPos[pos]) {
        if (need === 0) break;
        if (!chosen.has(p.id) && clubOk(p)) { add(p); xi.push(p); need--; }
      }
    }
    if (xi.length !== 11 || bench.length !== 4) continue;
    let cost = [...xi, ...bench].reduce((a, p) => a + p.now_cost, 0);

    // 3. Downgrade until affordable.
    let guard = 0;
    while (cost > budget && guard++ < 200) {
      let swap = null;
      for (let i = 0; i < xi.length; i++) {
        const out = xi[i];
        for (const p of byPos[out.position]) {
          if (chosen.has(p.id) || p.now_cost >= out.now_cost) continue;
          if (p.team !== out.team && !clubOk(p)) continue;
          const saved = out.now_cost - p.now_cost;
          const loss = val.get(out.id) - val.get(p.id);
          const ratio = loss / saved;
          if (!swap || ratio < swap.ratio) swap = { i, p, ratio, saved };
        }
      }
      if (!swap) break;
      remove(xi[swap.i]); add(swap.p); xi[swap.i] = swap.p; cost -= swap.saved;
    }
    if (cost > budget) continue;

    // 4. Spend what's left on upgrades.
    guard = 0;
    while (guard++ < 200) {
      let swap = null;
      for (let i = 0; i < xi.length; i++) {
        const out = xi[i];
        for (const p of byPos[out.position]) {
          if (chosen.has(p.id)) continue;
          const extra = p.now_cost - out.now_cost;
          if (cost + extra > budget) continue;
          if (p.team !== out.team && !clubOk(p)) continue;
          const gain = val.get(p.id) - val.get(out.id);
          if (gain > 1e-9 && (!swap || gain > swap.gain)) swap = { i, p, gain, extra };
        }
      }
      if (!swap) break;
      remove(xi[swap.i]); add(swap.p); xi[swap.i] = swap.p; cost += swap.extra;
    }

    const value = xi.reduce((a, p) => a + val.get(p.id), 0) + benchWeight * bench.reduce((a, p) => a + val.get(p.id), 0);
    if (!best || value > best.value) {
      best = { xi, bench, cost, value, formation: `${f.DEF}-${f.MID}-${f.FWD}` };
    }
  }
  return best;
}
