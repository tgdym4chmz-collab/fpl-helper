import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updatePredictions } from '../scripts/lib/predictions.mjs';

const proj = new Map([[1, { gws: { 16: { xp: 5.26 } } }], [2, { gws: { 16: { xp: 0.01 } } }]]);
const args = { season: '2026/27', gw: 16, deadline: '2026-12-19T11:00:00Z', proj };

test('saves rounded predictions before the deadline, skipping near-zero ones', () => {
  const r = updatePredictions(null, { ...args, now: new Date('2026-12-18T12:00:00Z') });
  assert.deepEqual(r.gws[16].xp, { 1: 5.3 });
});

test('frozen after the deadline, reset for a new season, keeps the last 10', () => {
  const before = updatePredictions(null, { ...args, now: new Date('2026-12-18T12:00:00Z') });
  const after = updatePredictions(before, { ...args, proj: new Map(), now: new Date('2026-12-19T12:00:00Z') });
  assert.deepEqual(after.gws[16].xp, { 1: 5.3 });
  assert.deepEqual(updatePredictions(before, { ...args, season: '2027/28', gw: null }).gws, {});
  let r = null;
  for (let g = 1; g <= 12; g++) r = updatePredictions(r, { ...args, gw: g, proj: new Map([[1, { gws: { [g]: { xp: 1 } } }]]), now: new Date('2026-01-01') });
  assert.deepEqual(Object.keys(r.gws).map(Number), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});
