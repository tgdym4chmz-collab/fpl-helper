import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFetchDue } from '../scripts/lib/schedule.mjs';

const at = (s) => new Date(s);
const deadlines = ['2026-12-19T11:00:00Z', '2026-12-29T18:00:00Z'];

test('fetches when there is no previous data', () => {
  assert.equal(isFetchDue({ now: at('2026-12-17T12:00:00Z'), lastUpdated: null }).due, true);
});

test('normal day: waits about 6 hours between fetches', () => {
  const base = { deadlines, priceChangeTimes: [] };
  assert.equal(isFetchDue({ ...base, now: at('2026-12-17T14:00:00Z'), lastUpdated: '2026-12-17T12:00:00Z' }).due, false);
  assert.equal(isFetchDue({ ...base, now: at('2026-12-17T18:00:00Z'), lastUpdated: '2026-12-17T12:00:00Z' }).due, true);
});

test('within 24 hours of a deadline: fetches every hour', () => {
  const r = isFetchDue({ now: at('2026-12-18T20:00:00Z'), lastUpdated: '2026-12-18T19:00:00Z', deadlines });
  assert.deepEqual(r, { due: true, reason: 'deadline within 24 hours' });
  assert.equal(isFetchDue({ now: at('2026-12-18T20:00:00Z'), lastUpdated: '2026-12-18T19:30:00Z', deadlines }).due, false);
});

test('just after a deadline: fetches so the new picks show', () => {
  const r = isFetchDue({ now: at('2026-12-19T12:00:00Z'), lastUpdated: '2026-12-19T10:30:00Z', deadlines });
  assert.equal(r.due, true);
});

test('fetches once after the overnight price changes', () => {
  const r = isFetchDue({
    now: at('2026-12-18T00:20:00Z'), lastUpdated: '2026-12-17T22:00:00Z',
    deadlines, priceChangeTimes: ['2026-12-18T00:00:00Z'],
  });
  assert.deepEqual(r, { due: true, reason: 'prices have changed' });
});

test('hourly while matches are being played', () => {
  const r = isFetchDue({ now: new Date('2026-12-20T15:00:00Z'), lastUpdated: '2026-12-20T13:50:00Z', deadlines: ['2026-12-19T11:00:00Z', '2026-12-26T11:00:00Z'], kickoffs: ['2026-12-20T14:00:00Z'] });
  assert.equal(r.due, true);
  assert.equal(r.reason, 'matches being played');
  const quiet = isFetchDue({ now: new Date('2026-12-20T19:00:00Z'), lastUpdated: '2026-12-20T17:50:00Z', deadlines: ['2026-12-19T11:00:00Z', '2026-12-26T11:00:00Z'], kickoffs: ['2026-12-20T14:00:00Z'] });
  assert.equal(quiet.due, false);
});
