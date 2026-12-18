import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recentRows } from '../js/views/profile.js';

test('recent rows are turned into named fields', () => {
  const recent = { fields: ['gw', 'minutes', 'points'], players: { 5: [[14, 90, 6], [15, 0, 0]] } };
  assert.deepEqual(recentRows(recent, 5), [{ gw: 14, minutes: 90, points: 6 }, { gw: 15, minutes: 0, points: 0 }]);
  assert.deepEqual(recentRows(recent, 9), []);
});
