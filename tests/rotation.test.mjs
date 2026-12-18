import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restDays, rotationRisks, busyGameweeks } from '../js/model/rotation.js';

const fixtures = [
  { id: 1, event: 16, team_h: 1, team_a: 2, kickoff_time: '2026-12-20T14:00:00Z' },
  { id: 2, event: 17, team_h: 3, team_a: 1, kickoff_time: '2026-12-26T15:00:00Z' },
  { id: 3, event: 18, team_h: 1, team_a: 3, kickoff_time: '2026-12-29T19:30:00Z' },
];

test('days since the previous match', () => {
  const r = restDays(fixtures);
  assert.equal(r.get('1:1'), undefined);
  assert.ok(Math.abs(r.get('1:3') - 3.1875) < 1e-9);
  assert.deepEqual(busyGameweeks(fixtures, [16, 17, 18]), [18]);
});

test('only flags players who do not always start', () => {
  const proj = new Map([[10, { mins: { pStart: 0.7 } }], [11, { mins: { pStart: 1 } }]]);
  const r = rotationRisks({ squad: [{ id: 10, team: 1 }, { id: 11, team: 1 }], fixtures, proj, gws: [16, 17, 18] });
  assert.equal(r.length, 1);
  assert.deepEqual({ id: r[0].id, gw: r[0].gw, home: r[0].home, opponent: r[0].opponent }, { id: 10, gw: 18, home: true, opponent: 3 });
});
