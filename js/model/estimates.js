// Best estimates of things the public FPL data doesn't show directly:
// how many free transfers you have, and what each player would sell for.
// Both can be corrected in the Planner.

/**
 * Free transfers for the next gameweek, replayed from your history.
 * Rules (checked against real history):
 *  - Gameweek 1: unlimited changes. You start GW2 with 1 free transfer.
 *  - Each gameweek you gain 1, up to the maximum (5).
 *  - Transfers you make use them up; extras cost a points hit.
 *  - In a Wildcard or Free Hit week your saved transfers are kept, but you don't gain one.
 * Whenever a week had a hit, we know exactly how many free transfers there were
 * (transfers made − hits), so the estimate corrects itself at that point.
 *
 * @param {Array} history    team.history: [{ event, event_transfers, event_transfers_cost }]
 * @param {Array} chipsUsed  team.chips_used: [{ name, event }]
 * @param {number} maxFt     most free transfers you can hold (from game rules: 1 + max_extra_free_transfers)
 * @param {number} hitCost   points per extra transfer (4)
 * @returns {{ ft: number, steps: Array<{ gw, before, used, hits, after }> }}
 */
export function estimateFreeTransfers(history, chipsUsed, maxFt = 5, hitCost = 4) {
  const chipGw = new Map((chipsUsed || []).map((c) => [c.event, c.name]));
  const rows = (history || []).slice().sort((a, b) => a.event - b.event);
  const steps = [];
  let ft = null;
  for (const h of rows) {
    if (ft === null) {
      // The first gameweek you played: unlimited changes, then 1 free transfer next week.
      ft = 1;
      steps.push({ gw: h.event, before: '∞', used: h.event_transfers, hits: 0, after: ft });
      continue;
    }
    const chip = chipGw.get(h.event);
    const hits = Math.round((h.event_transfers_cost || 0) / hitCost);
    let before = ft;
    if (hits > 0) before = Math.max(0, h.event_transfers - hits); // exact: re-anchor the estimate
    let after;
    if (chip === 'wildcard' || chip === 'freehit') {
      after = before; // kept, but no extra one for this week
    } else {
      after = Math.min(maxFt, Math.max(0, before - h.event_transfers) + 1);
    }
    steps.push({ gw: h.event, before, used: h.event_transfers, hits, chip: chip || null, after });
    ft = after;
  }
  return { ft: ft ?? 1, steps };
}

/**
 * FPL selling price: you keep half of any rise (rounded down to £0.1m), but
 * take the full fall. Prices are in tenths of £1m (e.g. 63 = £6.3m).
 */
export function sellingPrice(purchase, now) {
  if (purchase == null) return now;
  if (now <= purchase) return now;
  return purchase + Math.floor((now - purchase) / 2);
}

/**
 * What you paid for each player in your squad: his most recent transfer in,
 * ignoring Free Hit weeks (that team is reverted). If he isn't in your transfer
 * history, he's been there since the start, at his starting price.
 * @returns Map playerId → { purchase, now, sell, source }
 */
export function squadPrices(picks, transfers, chipsUsed, playersById) {
  const freeHitGws = new Set((chipsUsed || []).filter((c) => c.name === 'freehit').map((c) => c.event));
  const out = new Map();
  for (const pk of picks) {
    const p = playersById.get(pk.element);
    if (!p) continue;
    const ins = (transfers || [])
      .filter((t) => t.element_in === pk.element && !freeHitGws.has(t.event))
      .sort((a, b) => b.event - a.event || String(b.time).localeCompare(String(a.time)));
    let purchase;
    let source;
    if (ins.length) {
      purchase = ins[0].element_in_cost;
      source = `bought GW${ins[0].event}`;
    } else {
      purchase = p.now_cost - (p.cost_change_start || 0);
      source = 'start price';
    }
    out.set(pk.element, { purchase, now: p.now_cost, sell: sellingPrice(purchase, p.now_cost), source });
  }
  return out;
}

/**
 * Your real squad and bank, from the latest public picks. After a Free Hit week those
 * picks are the one-week team, which has gone, so use the squad from the week before.
 */
export function realSquad(team) {
  const from = team?.active_chip === 'freehit' && team.before?.picks?.length ? team.before : team;
  return { picks: from?.picks || [], bank: from?.entry_history?.bank ?? team?.last_deadline_bank ?? 0 };
}
