import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs } from '../js/ics.js';

test('calendar has future deadlines only, with a reminder', () => {
  const ics = buildIcs([
    { id: 15, deadline_time: '2026-12-12T11:00:00Z' },
    { id: 16, deadline_time: '2026-12-19T11:00:00Z' },
  ], { now: new Date('2026-12-18T00:00:00Z'), season: '2026/27' });
  assert.ok(!ics.includes('GW15'));
  assert.match(ics, /DTSTART:20261219T110000Z/);
  assert.match(ics, /SUMMARY:FPL GW16 deadline/);
  assert.match(ics, /TRIGGER:-PT3H/);
  assert.match(ics, /UID:fpl-helper-2026-27-gw16@fpl-helper/);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
});
