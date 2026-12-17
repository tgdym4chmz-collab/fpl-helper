import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trimPlayer, mergeLive, trimTeam } from '../scripts/lib/transform.mjs';

test('player numbers sent as text become real numbers', () => {
  const p = trimPlayer({ id: 1, element_type: 3, form: '5.2', now_cost: 80, expected_goals: '3.10', status: 'a' });
  assert.equal(p.position, 'MID');
  assert.equal(p.form, 5.2);
  assert.equal(p.expected_goals, 3.1);
});

test('recent stats drop players who never played and count fixtures', () => {
  const live = { elements: [
    { id: 1, stats: { minutes: 90, starts: 1, total_points: 6, expected_goals: '0.4', expected_assists: '0.1', expected_goals_conceded: '1.0', defensive_contribution: 3, bps: 20, bonus: 1 }, explain: [{}, {}] },
    { id: 2, stats: { minutes: 0, starts: 0, total_points: 0, expected_goals: '0', expected_assists: '0', expected_goals_conceded: '0', defensive_contribution: 0, bps: 0, bonus: 0 }, explain: [] },
  ] };
  const out = mergeLive([[15, live]]);
  assert.deepEqual(out[1][0], [15, 90, 1, 6, 0.4, 0.1, 1, 3, 20, 1, 2]);
  assert.equal(out[2], undefined);
});

test('team data never includes the manager\'s personal name', () => {
  const t = trimTeam({
    entry: { id: 9, name: 'My Team', player_first_name: 'Secret', player_last_name: 'Person', leagues: { classic: [] } },
    history: { current: [], past: [], chips: [] }, transfers: [], picks: null, picksEvent: 1,
  });
  assert.ok(!JSON.stringify(t).includes('Secret'));
});
