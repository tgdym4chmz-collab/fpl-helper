import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateFreeTransfers, sellingPrice, squadPrices, realSquad } from '../js/model/estimates.js';

const h = (event, event_transfers = 0, hits = 0) => ({ event, event_transfers, event_transfers_cost: hits * 4 });

test('selling price: keep half of a rise, rounded down; take all of a fall', () => {
  assert.equal(sellingPrice(60, 63), 61); // +0.3 → keep 0.1
  assert.equal(sellingPrice(48, 57), 52); // +0.9 → keep 0.4
  assert.equal(sellingPrice(60, 62), 61);
  assert.equal(sellingPrice(97, 95), 95); // fall: sell at current price
  assert.equal(sellingPrice(50, 50), 50);
});

test('free transfers: gain one a week, up to 5', () => {
  const r = estimateFreeTransfers([1, 2, 3, 4, 5, 6, 7, 8].map((gw) => h(gw)), [], 5);
  assert.equal(r.ft, 5);
});

test('free transfers: using them, and hits re-anchor the estimate', () => {
  // GW2 roll (→2), GW3 use 2 (→1), GW4 use 3 with 2 hits: so only 1 was free (→1)
  const r = estimateFreeTransfers([h(1), h(2), h(3, 2), h(4, 3, 2)], [], 5);
  assert.equal(r.ft, 1);
  assert.equal(r.steps.at(-1).before, 1);
});

test('free transfers: a wildcard or free hit week keeps them but adds none', () => {
  const r = estimateFreeTransfers([h(1), h(2), h(3, 10)], [{ name: 'wildcard', event: 3 }], 5);
  assert.equal(r.ft, 2);
  const fh = estimateFreeTransfers([h(1), h(2), h(3, 6)], [{ name: 'freehit', event: 3 }], 5);
  assert.equal(fh.ft, 2);
});

test('free transfers: matches a real season (2 free for GW16)', () => {
  // A real team's history this season, including every points hit.
  const history = [
    h(1), h(2), h(3, 2), h(4), h(5), h(6), h(7, 4, 1), h(8, 1), h(9, 1), h(10, 1),
    h(11), h(12, 3, 1), h(13), h(14, 3, 1), h(15),
  ];
  const chips = [{ name: '3xc', event: 3 }, { name: 'wildcard', event: 4 }, { name: 'bboost', event: 12 }];
  assert.equal(estimateFreeTransfers(history, chips, 5).ft, 2);
});

test('purchase price: latest transfer in, ignoring Free Hit weeks, else start price', () => {
  const players = new Map([
    [1, { id: 1, now_cost: 63, cost_change_start: 8 }],
    [2, { id: 2, now_cost: 50, cost_change_start: 0 }],
    [3, { id: 3, now_cost: 70, cost_change_start: 5 }],
  ]);
  const picks = [{ element: 1 }, { element: 2 }, { element: 3 }];
  const transfers = [
    { event: 4, element_in: 1, element_in_cost: 56 },
    { event: 7, element_in: 1, element_in_cost: 60 },
    { event: 9, element_in: 3, element_in_cost: 68 }, // Free Hit week: reverted
  ];
  const r = squadPrices(picks, transfers, [{ name: 'freehit', event: 9 }], players);
  assert.equal(r.get(1).purchase, 60);
  assert.equal(r.get(1).sell, 61);
  assert.equal(r.get(2).purchase, 50);
  assert.equal(r.get(3).purchase, 65); // start price = 70 − 5
  assert.equal(r.get(3).sell, 67);
});

test('after a Free Hit week, planning uses the squad and bank from before it', () => {
  const team = { picks: [{ element: 1 }], entry_history: { bank: 2 }, active_chip: 'freehit', before: { picks: [{ element: 9 }], entry_history: { bank: 34 } } };
  assert.deepEqual(realSquad(team), { picks: [{ element: 9 }], bank: 34 });
  assert.deepEqual(realSquad({ ...team, active_chip: null }), { picks: [{ element: 1 }], bank: 2 });
});
