import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actualPoints, predictionReport } from '../js/model/report.js';

const recent = { fields: ['gw', 'minutes', 'points'], players: { 1: [[15, 90, 2], [16, 90, 10], [16, 90, 3]], 2: [[16, 60, 2]], 3: [[16, 0, 0]] } };

test('actual points add up double gameweeks', () => {
  const a = actualPoints(recent, 16);
  assert.deepEqual(a.get(1), { points: 13, minutes: 180 });
  assert.deepEqual(a.get(3), { points: 0, minutes: 0 });
});

test('report: average error, top picks and your team', () => {
  const pred = { xp: { 1: 8, 2: 4 } };
  const picks = [{ element: 1, multiplier: 2, is_captain: true }, { element: 2, multiplier: 1 }, { element: 3, multiplier: 0 }];
  const r = predictionReport(pred, actualPoints(recent, 16), picks);
  assert.equal(r.count, 2);
  assert.equal(r.mae, (5 + 2) / 2);
  assert.equal(r.top[0].id, 1);
  assert.equal(r.hits, 1);
  assert.equal(r.team.predicted, 20);
  assert.equal(r.team.actual, 28);
  assert.deepEqual(r.team.captain, { id: 1, xp: 8, points: 13, multiplier: 2 });
});
