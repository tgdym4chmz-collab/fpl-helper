import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headToHead, rivalSquad } from '../js/model/rivals.js';
import { WEIGHTS } from '../config/weights.js';

const shape = ['GKP', 'GKP', 'DEF', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD'];
const players = new Map();
const proj = new Map();
const add = (id, position, xp) => {
  players.set(id, { id, position });
  proj.set(id, { gws: { 1: { xp, fixtures: [{ pPlay: 1 }] }, 2: { xp, fixtures: [{ pPlay: 1 }] } } });
};
shape.forEach((pos, i) => add(i + 1, pos, 3));
add(100, 'FWD', 8); // only I have him
const mine = [...shape.keys()].map((i) => i + 1).filter((id) => id !== 15).concat(100);
const theirs = [...shape.keys()].map((i) => i + 1);

test('only the differences between the squads matter', () => {
  const h = headToHead({ myIds: mine, rivalIds: theirs, playersById: players, proj, gws: [1, 2], W: WEIGHTS });
  assert.deepEqual(h.onlyMine.map((x) => x.id), [100]);
  assert.deepEqual(h.onlyTheirs.map((x) => x.id), [15]);
  assert.equal(h.shared.length, 14);
  // He starts and is captained instead of a 3-point player: 8×2 − (3 + 3) = +10 a week.
  assert.ok(Math.abs(h.weeks[0].swing - 10) < 1e-9, `swing ${h.weeks[0].swing}`);
  assert.ok(Math.abs(h.total - 20) < 1e-9);
});

test("after a Free Hit, a rival's real squad is the one from the week before", () => {
  const picks = [{ element: 1, multiplier: 2, is_captain: true }];
  assert.equal(rivalSquad({ picks, prev: [7, 8] }), picks);
  assert.deepEqual(rivalSquad({ picks, prev: [7, 8], active_chip: 'freehit' }).map((p) => p.element), [7, 8]);
  assert.equal(rivalSquad({ picks, active_chip: 'freehit' }), picks); // nothing saved from before
});
