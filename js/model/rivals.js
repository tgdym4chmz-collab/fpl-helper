// Mini-league analysis: who your rivals own, who they captain, what chips they
// have left, and how their teams are projected to score next gameweek.

import { pickLineup, pickCaptains } from './lineup.js';
import { chipStatus } from './chips.js';

const gwPlay = (g) => (!g || !g.fixtures.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));

/** Projected points for a squad next gameweek, if they pick their best lineup and captain. */
export function projectedSquadPoints(elementIds, playersById, proj, gw, W) {
  const items = elementIds.map((id) => {
    const p = playersById.get(id);
    const g = proj.get(id)?.gws[gw];
    return { id, position: p?.position ?? 'MID', xp: g?.xp ?? 0, pPlay: gwPlay(g) };
  });
  if (items.length !== 15) return null;
  const lu = pickLineup(items);
  const cap = pickCaptains(lu.starters, W.captainRiskAversion).captain;
  return lu.total + cap.xp;
}

/**
 * How many of the followed rivals own each player, and their "effective
 * ownership": the average multiplier (0 bench, 1 starter, 2 captain, 3 triple
 * captain). EO tells you how much a player's points move the league: if your
 * rivals' EO is 150% and you only own him, you lose ground when he scores.
 */
export function rivalOwnership(rivalTeams) {
  const n = rivalTeams.length || 1;
  const own = new Map();
  for (const t of rivalTeams) {
    for (const p of t.picks) {
      const o = own.get(p.element) || { owners: 0, eo: 0, captains: 0 };
      o.owners += 1;
      o.eo += p.multiplier;
      if (p.is_captain) o.captains += 1;
      own.set(p.element, o);
    }
  }
  for (const o of own.values()) { o.share = o.owners / n; o.eo /= n; }
  return own;
}

/**
 * @param {object} a
 * @param {object} a.league    one league from rivals.json
 * @param {object} a.managers  rivals.json managers
 * @param {Array}  a.myIds     your 15 player ids (after any transfers you've entered)
 * @returns analysis for the view
 */
export function analyseLeague({ league, managers, myIds, playersById, proj, gw, chips, W }) {
  const followed = league.followed.filter((e) => managers[e]);
  const rivalTeams = followed.map((e) => managers[e]);
  const own = rivalOwnership(rivalTeams);
  const mine = new Set(myIds);
  const me = league.entries.find((e) => e.me);
  const xpNext = (id) => proj.get(id)?.gws[gw]?.xp ?? 0;

  const myProjected = projectedSquadPoints(myIds, playersById, proj, gw, W);
  const rows = league.entries.map((e) => {
    const m = managers[e.entry];
    const ids = m ? m.picks.map((p) => p.element) : null;
    const chipsLeft = m
      ? chipStatus(chips, m.chips_used, gw).filter((c) => c.state === 'available').map((c) => c.name)
      : null;
    return {
      ...e,
      gap: me ? e.total - me.total : null,
      projected: e.me ? myProjected : ids ? projectedSquadPoints(ids, playersById, proj, gw, W) : null,
      chipsLeft,
      captain: m ? m.picks.find((p) => p.is_captain)?.element : null,
      followed: !!m,
    };
  });

  // Players most rivals have that you don't: the main risk to your league position.
  const threats = [...own.entries()]
    .filter(([id, o]) => !mine.has(id) && o.share >= 0.34)
    .map(([id, o]) => ({ id, ...o, xp: xpNext(id), risk: o.eo * xpNext(id) }))
    .sort((a, b) => b.risk - a.risk)
    .slice(0, 8);

  // Your players few rivals have: where you can gain ground.
  const differentials = myIds
    .map((id) => ({ id, ...(own.get(id) || { owners: 0, share: 0, eo: 0, captains: 0 }), xp: xpNext(id) }))
    .filter((d) => d.share <= 0.34)
    .sort((a, b) => b.xp - a.xp);

  const captains = [...own.entries()].filter(([, o]) => o.captains > 0)
    .map(([id, o]) => ({ id, count: o.captains }))
    .sort((a, b) => b.count - a.count);

  // Chips rivals still have that run out soon (e.g. the first-half chips by GW19).
  const expiring = {};
  for (const r of rows.filter((x) => x.followed)) {
    for (const name of r.chipsLeft || []) expiring[name] = (expiring[name] || 0) + 1;
  }

  return { rows, own, threats, differentials, captains, followedCount: followed.length, expiring, me, myProjected };
}

/**
 * You against one rival over the next few gameweeks: who only you have, who
 * only they have, and the expected points swing each week (both teams picking
 * their best lineup and captain). Shared players cancel out, so the swing comes
 * from the differences between the two squads.
 * @returns {{ onlyMine, onlyTheirs, shared, weeks: [{gw, mine, theirs, swing}], total }}
 */
export function headToHead({ myIds, rivalIds, playersById, proj, gws, W }) {
  const mine = new Set(myIds);
  const theirs = new Set(rivalIds);
  const sumXp = (id) => gws.reduce((a, g) => a + (proj.get(id)?.gws[g]?.xp ?? 0), 0);
  const list = (ids) => ids.map((id) => ({ id, xp: sumXp(id) })).sort((a, b) => b.xp - a.xp);
  const weeks = gws.map((gw) => {
    const m = projectedSquadPoints(myIds, playersById, proj, gw, W) ?? 0;
    const t = projectedSquadPoints(rivalIds, playersById, proj, gw, W) ?? 0;
    return { gw, mine: m, theirs: t, swing: m - t };
  });
  return {
    onlyMine: list(myIds.filter((id) => !theirs.has(id))),
    onlyTheirs: list(rivalIds.filter((id) => !mine.has(id))),
    shared: myIds.filter((id) => theirs.has(id)),
    weeks,
    total: weeks.reduce((a, w) => a + w.swing, 0),
  };
}

/**
 * What each rival changed this gameweek: players in their squad now that weren't
 * last gameweek, and the other way round. A Free Hit is shown as such (their squad
 * goes back afterwards). Plus the most popular moves among them.
 * @returns {{ rows: {entry, team, chip, in: number[], out: number[]}[], bought: {id, n}[], sold: {id, n}[] }}
 */
export function rivalMoves(league, managers) {
  const rows = [];
  const bought = new Map();
  const sold = new Map();
  for (const e of league.entries) {
    const m = managers[e.entry];
    if (e.me || !m?.picks?.length || !m.prev?.length) continue;
    const now = new Set(m.picks.map((p) => p.element));
    const before = new Set(m.prev);
    const ins = [...now].filter((id) => !before.has(id));
    const outs = [...before].filter((id) => !now.has(id));
    rows.push({ entry: e.entry, team: e.team, chip: m.active_chip || null, in: ins, out: outs, hits: m.event_transfers_cost || 0 });
    if (m.active_chip === 'freehit') continue; // temporary: don't count as real moves
    for (const id of ins) bought.set(id, (bought.get(id) || 0) + 1);
    for (const id of outs) sold.set(id, (sold.get(id) || 0) + 1);
  }
  const top = (mp) => [...mp].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || a.id - b.id).slice(0, 5);
  return { rows, bought: top(bought), sold: top(sold) };
}
