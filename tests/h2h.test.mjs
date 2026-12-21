import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headToHead } from '../js/model/rivals.js';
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

import { rivalMoves } from '../js/model/rivals.js';
test('rivalMoves lists changes and leaves Free Hit squads out of the counts', () => {
  const league = { entries: [{ entry: 1, team: 'A' }, { entry: 2, team: 'B' }, { entry: 3, team: 'Me', me: true }, { entry: 4, team: 'C' }] };
  const pk = (ids) => ids.map((element) => ({ element }));
  const managers = {
    1: { picks: pk([1, 2, 10]), prev: [1, 2, 3] },
    2: { picks: pk([1, 10, 11]), prev: [1, 3, 4], event_transfers_cost: 4 },
    4: { picks: pk([20, 21, 22]), prev: [1, 2, 3], active_chip: 'freehit' },
  };
  const r = rivalMoves(league, managers);
  assert.equal(r.rows.length, 3);
  assert.deepEqual(r.bought[0], { id: 10, n: 2 });
  assert.deepEqual(r.sold[0], { id: 3, n: 2 });
  assert.ok(!r.bought.some((b) => b.id === 20));
});
