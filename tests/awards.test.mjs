import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leagueAwards } from '../js/model/awards.js';

const picks = (cap, bench) => [
  ...Array.from({ length: 11 }, (_, i) => ({ element: i === 0 ? cap : 100 + i, position: i + 1, multiplier: i === 0 ? 2 : 1, is_captain: i === 0 })),
  ...bench.map((el, i) => ({ element: el, position: 12 + i, multiplier: 0, is_captain: false })),
];
const league = { entries: [
  { entry: 1, team: 'A', rank: 1, last_rank: 3, event_total: 80 },
  { entry: 2, team: 'B', rank: 2, last_rank: 1, event_total: 40 },
  { entry: 3, team: 'C', rank: 3, last_rank: 2, event_total: 55 },
] };
const managers = {
  1: { picks: picks(7, [9]), event_transfers_cost: 0, active_chip: null },
  2: { picks: picks(8, [9]), event_transfers_cost: 8, active_chip: null },
};
const pts = { 7: 12, 8: 2, 9: 6 };
const points = (id) => pts[id] ?? 1;

test('awards pick the right managers', () => {
  const a = Object.fromEntries(leagueAwards(league, managers, points).map((x) => [x.key, x]));
  assert.equal(a.top.who.team, 'A');
  assert.equal(a.climb.text, 'up 2 places to 1');
  assert.equal(a.fall.who.team, 'B');
  assert.equal(a.cap.text, '24 points');
  assert.equal(a.capfail.who.team, 'B');
  assert.equal(a.bench.text, '6 points left on the bench');
  assert.equal(a.hit.text, '−8 points');
  assert.equal(a.spoon.who.team, 'B');
});
