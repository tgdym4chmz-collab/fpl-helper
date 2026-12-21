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

import { applyAutoSubs, provisionalBonus } from '../js/model/review.js';

test('automatic substitutions keep a legal formation; vice takes over from a captain who did not play', () => {
  // 3-5-2 with DEF 2 and captain 7 not playing; bench order: GK 12, MID 13 (no minutes), FWD 14, DEF 15
  const mins = (id) => (id === 2 || id === 7 || id === 13 ? 0 : 90);
  const p2 = picks.map((p) => ({ ...p, is_vice_captain: p.element === 8 }));
  // make it 3 DEF: drop DEF 5 to the bench slot of 15 so DEF 2 can't be replaced by a MID
  const pos3 = [...pos]; pos3[4] = 'MID'; pos3[14] = 'DEF';
  const r = applyAutoSubs(p2, (id) => ({ position: pos3[id - 1] }), mins, () => 'played');
  const m = Object.fromEntries(r.picks.map((p) => [p.element, p.multiplier]));
  assert.deepEqual(r.subs, [{ out: 2, in: 15 }, { out: 7, in: 14 }]); // 13 didn't play; DEF needed for DEF 2
  assert.equal(m[8], 2); // vice-captain doubled
  assert.equal(m[2], 0); assert.equal(m[15], 1); assert.equal(m[14], 1);
});

test('provisional bonus: 3-2-1, ties share', () => {
  assert.deepEqual([...provisionalBonus([{ id: 1, bps: 30 }, { id: 2, bps: 25 }, { id: 3, bps: 20 }, { id: 4, bps: 10 }])], [[1, 3], [2, 2], [3, 1]]);
  assert.deepEqual([...provisionalBonus([{ id: 1, bps: 30 }, { id: 2, bps: 30 }, { id: 3, bps: 20 }, { id: 4, bps: 10 }])], [[1, 3], [2, 3], [3, 1]]);
});
