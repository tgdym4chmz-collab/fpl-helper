import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countdown, price, esc, setPieces } from '../js/format.js';

test('countdown to a deadline', () => {
  const now = new Date('2026-12-17T21:56:00Z');
  assert.equal(countdown('2026-12-19T11:00:00Z', now), '1d 13h 4m');
  assert.equal(countdown('2026-12-17T22:30:00Z', now), '34m');
  assert.equal(countdown('2026-12-17T20:00:00Z', now), null);
});

test('prices are shown in millions', () => {
  assert.equal(price(83), '£8.3m');
});

test('text from the API cannot inject HTML', () => {
  assert.equal(esc('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
});

test('set-piece text lists first and second choice duties only', () => {
  assert.equal(setPieces({ penalties_order: 1, direct_freekicks_order: 3, corners_and_indirect_freekicks_order: 2 }), 'Penalties (1st) · Corners (2nd)');
  assert.equal(setPieces({ penalties_order: null }), '');
});
