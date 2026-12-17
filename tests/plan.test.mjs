import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS } from '../config/weights.js';
import { planAhead, describeStep } from '../js/model/plan.js';

// 15 players and nobody else to buy, so every week is a roll: this checks the
// free transfer and chip bookkeeping on its own.
const shape = ['GKP', 'GKP', 'DEF', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD'];
const squad = shape.map((position, i) => ({ id: i + 1, position, team: (i % 8) + 1, now_cost: 50, can_select: true, status: 'a' }));
const proj = new Map(squad.map((p) => {
  const gws = {};
  for (let g = 1; g <= 38; g++) gws[g] = { xp: 3, fixtures: [{ pPlay: 0.9 }] };
  return [p.id, { gws, total: 18 }];
}));
const base = { squad, bank: 0, sellPrices: new Map(squad.map((p) => [p.id, 50])), players: squad, proj, W: WEIGHTS, rules: { team_limit: 3, maxFt: 5 } };

test('rolling adds a free transfer each week, up to the maximum', () => {
  const steps = planAhead({ ...base, ft: 3, fromGw: 10, weeks: 4 });
  assert.deepEqual(steps.map((s) => s.ftBefore), [3, 4, 5, 5]);
  assert.ok(steps.every((s) => s.moves.length === 0));
});

test('a Free Hit week keeps your saved transfers but adds none, and leaves the squad alone', () => {
  const chipPlan = [{ chip: { name: 'freehit' }, gw: 11 }];
  const steps = planAhead({ ...base, ft: 1, fromGw: 10, weeks: 4, chipPlan });
  assert.deepEqual(steps.map((s) => s.ftBefore), [1, 2, 2, 3]);
  assert.equal(steps[1].chip, 'freehit');
  assert.deepEqual(steps[1].squad.map((p) => p.id), squad.map((p) => p.id));
});

test('a Wildcard week swaps in the Wildcard team', () => {
  const team = { xi: squad.slice(0, 11), bench: squad.slice(11), cost: 700 };
  const steps = planAhead({ ...base, ft: 2, fromGw: 30, weeks: 2, chipPlan: [{ chip: { name: 'wildcard' }, gw: 30, detail: { team } }] });
  assert.equal(steps[0].rebuilt, true);
  assert.equal(steps[0].bank, 750 - 700);
  assert.equal(steps[1].ftBefore, 2);
});

test('the plan stops at GW38', () => {
  assert.equal(planAhead({ ...base, ft: 1, fromGw: 37, weeks: 5 }).length, 2);
});

test('plan steps read clearly', () => {
  assert.equal(describeStep({ ftBefore: 1, moves: [], chip: null }), 'Roll (1 free transfer)');
  assert.equal(describeStep({ ftBefore: 2, moves: [{ outName: 'A', inName: 'B' }], chip: 'bboost', hits: 0 }), 'A → B (2 free transfers) + Bench Boost');
  assert.match(describeStep({ ftBefore: 1, moves: [{ outName: 'A', inName: 'B' }, { outName: 'C', inName: 'D' }], hits: 1, hitCost: 4 }), /−4 hit/);
});

import { marketTrend, nextPriceChange } from '../js/model/market.js';

test('transfer trends: big net buys relative to owners flag a likely rise', () => {
  const total = 10_000_000;
  assert.equal(marketTrend({ selected_by_percent: 10, transfers_in_event: 150000, transfers_out_event: 20000 }, total).level, 'up2');
  assert.equal(marketTrend({ selected_by_percent: 10, transfers_in_event: 60000, transfers_out_event: 20000 }, total).level, 'up');
  assert.equal(marketTrend({ selected_by_percent: 50, transfers_in_event: 60000, transfers_out_event: 20000 }, total).level, null); // tiny for his ownership
  assert.equal(marketTrend({ selected_by_percent: 5, transfers_in_event: 1000, transfers_out_event: 80000 }, total).level, 'down2');
  assert.equal(marketTrend({ selected_by_percent: 5, transfers_in_event: 1000, transfers_out_event: 80000 }, total).netText, '−79k');
});

test('next price change is the first one still to come', () => {
  const d = nextPriceChange(['2026-12-18T00:00:00Z', '2026-12-19T00:00:00Z'], new Date('2026-12-18T09:00:00Z'));
  assert.equal(d.toISOString(), '2026-12-19T00:00:00.000Z');
});
