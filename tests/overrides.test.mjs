import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withNews, applyOverrides } from '../js/overrides.js';
import { availability } from '../js/model/xp.js';
import { WEIGHTS } from '../config/weights.js';

const model = { W: WEIGHTS };
const p = { id: 1, status: 'd', chance_of_playing_next_round: 25, news: 'Knock - 25% chance of playing' };

test('"fit" makes a doubtful player fully available', () => {
  const q = withNews(p, 'fit');
  assert.equal(availability(model, q, 0), 1);
  assert.equal(q.fplChance, 25); // FPL's view is kept for display
});

test('"out this week" means 0 now, then likely back', () => {
  const q = withNews({ ...p, status: 'a', chance_of_playing_next_round: null, news: '' }, 'out');
  assert.equal(availability(model, q, 0), 0);
  assert.ok(availability(model, q, 2) > 0);
});

test('"out for weeks" keeps him out of the whole projection', () => {
  const q = withNews(p, 'long');
  for (const ahead of [0, 2, 5]) assert.equal(availability(model, q, ahead), 0);
});

test('a percentage is used as given', () => {
  assert.equal(availability(model, withNews(p, '75'), 0), 0.75);
});

test('only the players you chose are changed', () => {
  const out = applyOverrides([p, { id: 2, status: 'a' }], { players: { 1: 'fit' } });
  assert.equal(out[0].status, 'a');
  assert.equal(out[1].overridden, undefined);
});

test('"will start" is marked so the model treats the start as certain', () => {
  const q = withNews({ ...p, status: 'a', news: '' }, 'starts');
  assert.equal(q.willStart, true);
  assert.equal(availability(model, q, 0), 1);
  assert.equal(withNews(p, 'fit').willStart, undefined);
});
