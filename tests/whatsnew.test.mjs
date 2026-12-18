import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeChanges } from '../js/views/whatsnew.js';

const base = {
  gw: 16, made: 0, moves: ['A → B'], captain: 'Haaland',
  players: { 1: { name: 'Saka', news: '', status: 'a', cost: 100 }, 2: { name: 'Isak', news: '', status: 'a', cost: 90 } },
};

test('no changes gives an empty list', () => {
  assert.deepEqual(describeChanges(base, structuredClone(base)), []);
});

test('reports news, price and advice changes', () => {
  const cur = structuredClone(base);
  cur.players[1].news = 'Knock - 75% chance of playing';
  cur.players[1].status = 'd';
  cur.players[2].cost = 89;
  cur.moves = [];
  cur.captain = 'Salah';
  const out = describeChanges(base, cur).join('\n');
  assert.match(out, /Saka.*Knock/);
  assert.match(out, /Isak.*fell to £8\.9m/);
  assert.match(out, /Transfer advice changed: now save/);
  assert.match(out, /Captain changed: <b>Salah/);
});

test('advice changes are ignored after you have made transfers or in a new gameweek', () => {
  const cur = { ...structuredClone(base), made: 1, moves: [], captain: 'Salah' };
  assert.deepEqual(describeChanges(base, cur), []);
  assert.deepEqual(describeChanges(base, { ...cur, made: 0, gw: 17 }), []);
});
