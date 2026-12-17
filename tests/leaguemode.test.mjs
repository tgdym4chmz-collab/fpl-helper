import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leagueSituation, adjustProjections } from '../js/model/leaguemode.js';

const W = { leagueModeWeight: 0.2 };
// Two rivals: both own player 1 and captain him; nobody owns player 2.
const managers = {
  10: { picks: [{ element: 1, multiplier: 2, is_captain: true }] },
  11: { picks: [{ element: 1, multiplier: 2, is_captain: true }] },
};
const league = (myRank) => ({
  followed: [10, 11],
  entries: [
    { entry: myRank === 1 ? 1 : 10, rank: 1, total: 1000, me: myRank === 1 },
    { entry: myRank === 1 ? 10 : 1, rank: 2, total: 980, me: myRank === 2 },
    { entry: 11, rank: 3, total: 950 },
  ],
});

test('leading: popular players get a small boost, differentials none', () => {
  const s = leagueSituation({ league: league(1), managers, W });
  assert.equal(s.leading, true);
  assert.equal(s.leadOverSecond, 20);
  assert.ok(Math.abs(s.factor(1) - 1.2) < 1e-9);
  assert.equal(s.factor(2), 1);
  assert.ok(s.captainFactor(1) > s.captainFactor(2));
});

test('chasing: differentials get the boost, template players none', () => {
  const s = leagueSituation({ league: league(2), managers, W });
  assert.equal(s.leading, false);
  assert.equal(s.gapToFirst, 20);
  assert.equal(s.factor(1), 1);
  assert.ok(Math.abs(s.factor(2) - 1.2) < 1e-9);
  assert.ok(s.captainFactor(2) > s.captainFactor(1));
});

test('the boost is capped by the weight, so it only tips close calls', () => {
  const s = leagueSituation({ league: league(2), managers, W });
  for (const id of [1, 2, 3]) assert.ok(s.factor(id) >= 1 && s.factor(id) <= 1 + W.leagueModeWeight);
});

test('adjustProjections scales every gameweek and the total, leaving the original alone', () => {
  const proj = new Map([[2, { total: 10, gws: { 16: { xp: 4 }, 17: { xp: 6 } } }]]);
  const out = adjustProjections(proj, () => 1.5);
  assert.equal(out.get(2).total, 15);
  assert.equal(out.get(2).gws[17].xp, 9);
  assert.equal(proj.get(2).total, 10);
});
