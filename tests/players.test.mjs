import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerRows } from '../js/views/players.js';

const mk = (id, position, now_cost, xp, extra = {}) => ({ id, web_name: `P${id}`, first_name: '', second_name: '', team: 1, position, now_cost, status: 'a', ...extra, _xp: xp });
const players = [mk(1, 'MID', 100, 6), mk(2, 'DEF', 45, 4), mk(3, 'DEF', 50, 5, { status: 'i', chance_of_playing_next_round: 0 }), mk(4, 'FWD', 60, 3, { removed: true })];
const ctx = {
  projFrom: 16, projTo: 17,
  bootstrap: { players },
  teamsById: new Map([[1, { name: 'Leeds', short_name: 'LEE' }]]),
  proj: new Map(players.map((p) => [p.id, { gws: { 16: { xp: p._xp }, 17: { xp: p._xp } } }])),
};
const opts = { pos: 'ALL', maxPrice: '', search: '', weeks: 2, sort: 'xp', fitOnly: true };

test('sorts by xP and leaves out removed and injured players', () => {
  assert.deepEqual(playerRows(ctx, opts).map((r) => r.p.id), [1, 2]);
  assert.deepEqual(playerRows(ctx, { ...opts, fitOnly: false }).map((r) => r.p.id), [1, 3, 2]);
});

test('filters by position, price and search; sorts by value', () => {
  assert.deepEqual(playerRows(ctx, { ...opts, pos: 'DEF', fitOnly: false }).map((r) => r.p.id), [3, 2]);
  assert.deepEqual(playerRows(ctx, { ...opts, maxPrice: '5' }).map((r) => r.p.id), [2]);
  assert.equal(playerRows(ctx, { ...opts, search: 'lee' }).length, 2);
  const v = playerRows(ctx, { ...opts, sort: 'value' });
  assert.equal(v[0].p.id, 2); // 8 xP for £4.5m beats 12 for £10m
  assert.equal(v[0].xp, 8);
});
