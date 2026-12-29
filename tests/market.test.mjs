import { test } from 'node:test';
import assert from 'node:assert/strict';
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
