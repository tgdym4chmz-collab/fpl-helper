// Planning transfers several weeks ahead, not just this week.
//
// For each of the next few gameweeks, in order:
//   1. Take the squad, bank and free transfers you'd have by then (after the
//      earlier weeks' planned moves).
//   2. Run the normal transfer search for that week, looking 6 weeks ahead from it.
//      It already weighs "move now" against "save the transfer for next week".
//   3. Apply the chosen moves and carry the squad, bank and free transfers forward.
// Chip weeks follow the chip plan: in a Free Hit week your squad doesn't change
// (the Free Hit team is only for that week); a Wildcard week rebuilds the squad.
// Free transfers follow this season's rules: +1 a week up to the maximum, and
// kept (but not added to) in a Wildcard or Free Hit week.
//
// Later weeks are provisional: injuries, form and prices will change, and the
// plan is worked out again from fresh data every time the site updates.

import { suggestTransfers, freeTransfersNextWeek } from './transfers.js';

/**
 * @param {object} a
 * @param {Array}  a.squad, a.bank, a.ft, a.sellPrices, a.players, a.proj (must cover fromGw to GW38)
 * @param {number} a.fromGw   the next deadline's gameweek
 * @param {number} a.weeks    how many gameweeks to plan
 * @param {Array}  a.chipPlan seasonChipPlan().plan
 * @returns {Array<{ gw, ftBefore, chip, moves, hits, hitCost, gain, squad, bank }>}
 */
export function planAhead({ squad, bank, ft, sellPrices, players, proj, fromGw, weeks = 4, chipPlan = [], W, rules }) {
  const maxFt = rules.maxFt ?? 5;
  const steps = [];
  let cur = squad.slice();
  let money = bank;
  let free = ft;
  const prices = new Map(sellPrices);
  const last = Math.min(fromGw + weeks - 1, 38);

  for (let gw = fromGw; gw <= last; gw++) {
    const chip = chipPlan.find((p) => p.gw === gw)?.chip.name || null;
    const step = { gw, ftBefore: free, chip, moves: [], hits: 0, hitCost: 0, gain: null };

    if (chip === 'freehit') {
      // A one-week team: your own squad is untouched and your saved transfers are kept.
      steps.push({ ...step, squad: cur, bank: money });
      continue;
    }
    if (chip === 'wildcard') {
      const team = chipPlan.find((p) => p.gw === gw)?.detail?.team;
      if (team) {
        const next = [...team.xi, ...team.bench];
        const budget = money + cur.reduce((a, p) => a + (prices.get(p.id) ?? p.now_cost), 0);
        for (const p of next) if (!cur.some((q) => q.id === p.id)) prices.set(p.id, p.now_cost);
        cur = next;
        money = budget - team.cost;
      }
      steps.push({ ...step, squad: cur, bank: money, rebuilt: !!team });
      continue;
    }

    const gws = [];
    for (let g = gw; g <= Math.min(gw + W.decisionHorizon - 1, 38); g++) gws.push(g);
    const res = suggestTransfers({ squad: cur, bank: money, ft: free, sellPrices: prices, players, proj, gws, W, rules });
    const c = res.choice;
    const moves = c.result ? c.result.moves : [];
    for (const m of moves) {
      money += (prices.get(m.out.id) ?? m.out.now_cost) - m.in.now_cost;
      prices.set(m.in.id, m.in.now_cost);
    }
    const outIds = new Set(moves.map((m) => m.out.id));
    cur = cur.filter((p) => !outIds.has(p.id)).concat(moves.map((m) => m.in));
    steps.push({ ...step, chip, moves, hits: c.hits, hitCost: c.hitCost, gain: c.result, squad: cur, bank: money });
    free = freeTransfersNextWeek(free, moves.length, maxFt);
  }
  return steps;
}

const CHIP_NAMES = { freehit: 'Free Hit', wildcard: 'Wildcard', bboost: 'Bench Boost', '3xc': 'Triple Captain' };

/** One week of the look-ahead plan in plain words (used by the site and the reminder). */
export function describeStep(st) {
  const ft = `${st.ftBefore} free transfer${st.ftBefore === 1 ? '' : 's'}`;
  if (st.chip === 'freehit') return `Free Hit week: your own squad stays as it is (${ft} kept for next week)`;
  if (st.chip === 'wildcard') return `Wildcard: rebuild the squad (${ft} kept)`;
  const chip = st.chip ? ` + ${CHIP_NAMES[st.chip] || st.chip}` : '';
  if (!st.moves.length) return `Roll (${ft})${chip}`;
  const moves = st.moves.map((m) => `${m.outName} → ${m.inName}`).join(', ');
  return `${moves}${st.hits ? ` (−${st.hitCost} hit)` : ''} (${ft})${chip}`;
}
