// League mode: tilts transfer and captain advice towards winning a mini-league
// rather than just scoring the most points.
//
// The honest maths: rivals owning a player doesn't change how many points you
// can EXPECT to gain on them. It changes the RISK.
//  - If you're LEADING, owning the players your rivals own means that when they
//    score, you score too, so the gap stays safe. → small boost to popular players.
//  - If you're CHASING, you need players your rivals DON'T own to score, or you
//    can't catch up. → small boost to differentials.
// The boost is deliberately small (leagueModeWeight in config/weights.js), so it
// only tips close decisions. It never makes a clearly worse player look better.

import { rivalOwnership } from './rivals.js';

/**
 * Works out the league situation and the boost factor for each player.
 * @returns {{ leading, gapToFirst, gapToSecond, factor(id): number, captainFactor(id): number, ownership }}
 */
export function leagueSituation({ league, managers, W }) {
  const followed = league.followed.filter((e) => managers[e]);
  const ownership = rivalOwnership(followed.map((e) => managers[e]));
  const me = league.entries.find((e) => e.me);
  const leading = me?.rank === 1;
  const first = league.entries[0];
  const second = league.entries.find((e) => e.rank === 2);
  const w = W.leagueModeWeight;
  const share = (id) => ownership.get(id)?.share ?? 0;
  const capShare = (id) => (followed.length ? (ownership.get(id)?.captains ?? 0) / followed.length : 0);
  return {
    leading,
    rank: me?.rank ?? null,
    gapToFirst: me ? first.total - me.total : null,
    leadOverSecond: leading && second ? me.total - second.total : null,
    ownership,
    // Multiplies a player's expected points when making decisions in league mode.
    factor: (id) => 1 + w * (leading ? share(id) : 1 - share(id)),
    captainFactor: (id) => 1 + w * (leading ? capShare(id) : 1 - capShare(id)),
  };
}

/**
 * A copy of the projections with each player's expected points multiplied by
 * his league-mode factor. Used only for decisions (transfers and captain), not
 * for the points shown as predictions.
 */
export function adjustProjections(proj, factor) {
  const out = new Map();
  for (const [id, pr] of proj) {
    const f = factor(id);
    const gws = {};
    for (const [gw, g] of Object.entries(pr.gws)) gws[gw] = { ...g, xp: g.xp * f };
    out.set(id, { ...pr, gws, total: pr.total * f });
  }
  return out;
}
