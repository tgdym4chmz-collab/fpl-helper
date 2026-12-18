// Your own transfer plan ("draft"): transfers you're thinking of making in future
// gameweeks. Works out, week by week, the squad, money in the bank, free transfers,
// points hits and expected points, against making no transfers at all.

import { squadPoints } from './rating.js';

/**
 * @param {object} a
 * @param {{gw:number,out:number,in:number}[]} a.moves  planned transfers
 * @returns {{ weeks: object[], total, baseTotal, hitsTotal, problems: string[] }}
 */
export function simulateDraft({ squad, bank, ft, maxFt, sellPrices, moves, proj, gws, playersById, hitCost = 4, teamLimit = 3 }) {
  let cur = squad.slice();
  let money = bank;
  let free = ft;
  const sell = new Map(sellPrices);
  const weeks = [];
  const problems = [];
  let total = 0; let baseTotal = 0; let hitsTotal = 0;
  for (const gw of gws) {
    const done = [];
    for (const m of moves.filter((x) => x.gw === gw)) {
      const out = cur.find((p) => p.id === m.out);
      const inP = playersById.get(m.in);
      const why = !out ? 'you no longer own the player being sold'
        : !inP ? 'unknown player'
        : inP.position !== out.position ? 'positions differ'
        : cur.some((p) => p.id === inP.id) ? `you already own ${inP.web_name}`
        : (sell.get(out.id) ?? out.now_cost) + money < inP.now_cost ? `not enough money: £${((inP.now_cost - (sell.get(out.id) ?? out.now_cost) - money) / 10).toFixed(1)}m short`
        : cur.filter((p) => p.team === inP.team && p.id !== out.id).length >= teamLimit ? `already ${teamLimit} players from that club`
        : null;
      if (why) { problems.push(`GW${gw}: ${out?.web_name ?? '?'} → ${inP?.web_name ?? '?'} skipped (${why})`); continue; }
      money += (sell.get(out.id) ?? out.now_cost) - inP.now_cost;
      sell.set(inP.id, inP.now_cost);
      cur = cur.map((p) => (p.id === out.id ? inP : p));
      done.push({ ...m, outName: out.web_name, inName: inP.web_name });
    }
    const hits = Math.max(0, done.length - free);
    const xp = squadPoints(cur, proj, [gw]) - hits * hitCost;
    const base = squadPoints(squad, proj, [gw]);
    weeks.push({ gw, moves: done, ftBefore: free, hits, bank: money, xp, base, squad: cur });
    total += xp; baseTotal += base; hitsTotal += hits * hitCost;
    free = Math.min(maxFt, Math.max(0, free - done.length) + 1);
  }
  return { weeks, total, baseTotal, hitsTotal, problems };
}
