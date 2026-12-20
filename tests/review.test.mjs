import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewGameweek, gameweekLessons } from '../js/model/review.js';
import { updateMyGws } from '../scripts/lib/mygws.mjs';

const pos = ['GKP', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'GKP', 'MID', 'FWD', 'DEF'];
const picks = pos.map((p, i) => ({ element: i + 1, position: i + 1, multiplier: i < 11 ? (i === 6 ? 2 : 1) : 0, is_captain: i === 6 }));
const player = (id) => ({ position: pos[id - 1] });
const xp = { 7: 6, 13: 4.5, 11: 4 }; // captain 7; bench MID 13 rated above starting FWD 11
const pts = { 7: 2, 13: 12, 11: 1, 2: 15 };
const base = { picks, player, xpOf: (id) => xp[id] ?? 3, ptsOf: (id) => pts[id] ?? 2, stateOf: () => 'played' };

test('review splits luck and decisions', () => {
  const r = reviewGameweek({ ...base, transfers: [{ in: 13, out: 99 }], hitCost: 4 });
  assert.equal(r.actualBeforeHits, 2 * 2 + 15 + 1 + 8 * 2);
  assert.equal(r.actual, r.actualBeforeHits - 4);
  assert.equal(r.bench.points, 12 + 2 + 2 + 2);
  assert.equal(r.bestCaptain.id, 2);
  assert.ok(r.site.startedNotYou.includes(13)); // the site would have started 13
  assert.equal(r.site.diff, 10); // 13 (12 pts) starts instead of a 2-point player
  assert.equal(r.transferNet, 12 - 2 - 4);
  const lessons = gameweekLessons(r, (id) => `P${id}`);
  assert.ok(lessons.some((l) => /Captain P7 scored 2; P2 scored 15/.test(l.text)));
  assert.ok(lessons.some((l) => /would have scored 10 more/.test(l.text)));
});

test('remaining expected points while a gameweek is being played', () => {
  const r = reviewGameweek({ ...base, stateOf: (id) => (id <= 6 ? 'played' : 'to play') });
  assert.equal(r.waitingCount, 5);
  assert.equal(r.remaining, 6 * 2 + 3 + 3 + 3 + 4);
  assert.equal(r.projected, r.actual + r.remaining);
});

test('my-gws keeps picks per gameweek and resets each season', () => {
  const team = { picks_event: 16, picks, active_chip: null, entry_history: { event_transfers_cost: 4 }, transfers: [{ event: 16, element_in: 5, element_out: 9 }, { event: 15, element_in: 1, element_out: 2 }] };
  const r = updateMyGws(null, { season: '2026/27', team });
  assert.equal(r.gws[16].hitCost, 4);
  assert.deepEqual(r.gws[16].transfers, [{ in: 5, out: 9 }]);
  assert.deepEqual(updateMyGws(r, { season: '2027/28', team: null }).gws, {});
});
