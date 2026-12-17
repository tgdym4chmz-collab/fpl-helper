import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipStatus } from '../js/model/chips.js';

// This season's chip set, as given by the FPL game data: one of each chip per half.
const CHIPS = [
  { id: 1, name: 'wildcard', start_event: 2, stop_event: 19 },
  { id: 2, name: 'wildcard', start_event: 20, stop_event: 38 },
  { id: 3, name: 'freehit', start_event: 2, stop_event: 19 },
  { id: 4, name: 'bboost', start_event: 1, stop_event: 19 },
  { id: 5, name: '3xc', start_event: 1, stop_event: 19 },
  { id: 6, name: 'freehit', start_event: 20, stop_event: 38 },
  { id: 7, name: 'bboost', start_event: 20, stop_event: 38 },
  { id: 8, name: '3xc', start_event: 20, stop_event: 38 },
];
const byId = (list) => Object.fromEntries(list.map((c) => [c.id, c]));

test('used chips are matched to the half of the season they were played in', () => {
  const s = byId(chipStatus(CHIPS, [{ name: 'wildcard', event: 4 }, { name: '3xc', event: 3 }], 16));
  assert.equal(s[1].state, 'used');
  assert.equal(s[1].usedIn, 4);
  assert.equal(s[2].state, 'upcoming'); // the second wildcard isn't touched
  assert.equal(s[5].state, 'used');
  assert.equal(s[3].state, 'available');
});

test('unused first-half chips expire after GW19', () => {
  const s = byId(chipStatus(CHIPS, [], 20));
  assert.equal(s[3].state, 'expired');
  assert.equal(s[6].state, 'available');
});

test('a chip used in the second half does not use up the first-half copy', () => {
  const s = byId(chipStatus(CHIPS, [{ name: 'freehit', event: 25 }], 26));
  assert.equal(s[3].state, 'expired');
  assert.equal(s[6].state, 'used');
});

test('GW19 is still inside the first-half window', () => {
  const s = byId(chipStatus(CHIPS, [], 19));
  assert.equal(s[3].state, 'available');
});
