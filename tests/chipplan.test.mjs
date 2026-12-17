import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planChips, holdValues } from '../js/model/chips.js';
import { bestSquad, SQUAD_SHAPE } from '../js/model/optimise.js';

const chip = (name, start, stop) => ({ name, label: name, start_event: start, stop_event: stop });
// values[gw][chip] = { value }
const vals = (table) => Object.fromEntries(Object.entries(table).map(([gw, row]) =>
  [gw, Object.fromEntries(Object.entries(row).map(([k, v]) => [k, { value: v }]))]));

test('a chip that expires in view is played in its best week, never held', () => {
  const r = planChips([chip('freehit', 2, 19)], vals({ 16: { freehit: 4 }, 17: { freehit: 4.7 }, 18: { freehit: 1 }, 19: { freehit: 2 } }), [16, 17, 18, 19], { freehit: 99 });
  assert.equal(r.plan[0].gw, 17);
  assert.equal(r.plan[0].hold, false);
});

test('a chip with a long window is held unless a week beats the hold value', () => {
  const values = vals({ 20: { bboost: 10 }, 21: { bboost: 25 } });
  assert.equal(planChips([chip('bboost', 20, 38)], values, [20, 21], { bboost: 20 }).plan[0].gw, 21);
  assert.equal(planChips([chip('bboost', 20, 38)], values, [20, 21], { bboost: 30 }).plan[0].hold, true);
});

test('only one chip per gameweek', () => {
  const values = vals({ 18: { bboost: 20, '3xc': 15 }, 19: { bboost: 5, '3xc': 4 } });
  const r = planChips([chip('bboost', 1, 19), chip('3xc', 1, 19)], values, [18, 19], {});
  const weeks = r.plan.map((p) => p.gw);
  assert.notEqual(weeks[0], weeks[1]);
  assert.equal(r.total, 24); // BB in 18 (20) + TC in 19 (4) beats TC in 18 (15) + BB in 19 (5)
});

test('chips stay inside their own windows', () => {
  const values = vals({ 19: { freehit: 1 }, 20: { freehit: 50 } });
  const r = planChips([chip('freehit', 2, 19)], values, [19, 20], {});
  assert.equal(r.plan[0].gw, 19);
});

test('no Free Hit in back-to-back weeks (GW19 then GW20)', () => {
  const values = vals({ 18: { freehit: 3 }, 19: { freehit: 10 }, 20: { freehit: 10 }, 21: { freehit: 1 } });
  const r = planChips([chip('freehit', 2, 19), chip('freehit', 20, 38)], values, [18, 19, 20, 21], { freehit: 0 });
  const [a, b] = r.plan.map((p) => p.gw);
  assert.ok(b == null || Math.abs(a - b) !== 1, `planned GW${a} and GW${b}`);
  assert.equal(r.total, 13); // e.g. GW19 (10) + GW21 (1) or GW18 (3) + GW20 (10)
});

test('hold value is at least the double-gameweek multiple of a normal week', () => {
  const values = vals({ 20: { bboost: 10 }, 21: { bboost: 14 } });
  const hv = holdValues(values, [20, 21], { chipHoldValue: { bboost: 5 }, chipDoubleMultiplier: 1.5 });
  assert.equal(hv.bboost, 18); // average 12 × 1.5
});

// ---- best squad builder
let id = 0;
const mk = (position, team, now_cost, xp) => ({ id: ++id, position, team, now_cost, xp });
function pool() {
  id = 0;
  const players = [];
  let team = 1;
  for (const [pos, n] of Object.entries({ GKP: 6, DEF: 12, MID: 12, FWD: 8 })) {
    for (let i = 0; i < n; i++) players.push(mk(pos, (team++ % 10) + 1, 40 + i * 5, 2 + i * 0.5));
  }
  return players;
}

test('best squad has the right shape, fits the budget and the club limit', () => {
  const players = pool();
  const s = bestSquad(players, (p) => p.xp, 1000, { teamLimit: 3 });
  const all = [...s.xi, ...s.bench];
  assert.equal(all.length, 15);
  for (const [pos, n] of Object.entries(SQUAD_SHAPE)) assert.equal(all.filter((p) => p.position === pos).length, n);
  assert.ok(s.cost <= 1000);
  const clubs = new Map();
  for (const p of all) clubs.set(p.team, (clubs.get(p.team) || 0) + 1);
  assert.ok([...clubs.values()].every((n) => n <= 3));
  assert.equal(new Set(all.map((p) => p.id)).size, 15);
});

test('more money buys a better team', () => {
  const players = pool();
  const cheap = bestSquad(players, (p) => p.xp, 750);
  const rich = bestSquad(players, (p) => p.xp, 1100);
  assert.ok(cheap.cost <= 750 && rich.cost <= 1100);
  assert.ok(rich.value > cheap.value);
});
