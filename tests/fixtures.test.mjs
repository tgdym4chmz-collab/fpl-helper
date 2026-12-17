import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamFixtures, easeScore, fixtureTable, blankDoubleSummary, unscheduled } from '../js/model/fixtures.js';

// A tiny made-up league: team 1 has a double in GW2, team 3 blanks in GW2.
const fx = (id, event, h, a, hd, ad) => ({ id, event, team_h: h, team_a: a, team_h_difficulty: hd, team_a_difficulty: ad, finished: false });
const FIXTURES = [
  fx(1, 1, 1, 2, 2, 4),
  fx(2, 1, 3, 4, 3, 3),
  fx(3, 2, 1, 4, 2, 4),
  fx(4, 2, 2, 1, 3, 3),
  fx(5, null, 3, 2, 3, 3), // postponed, not rescheduled yet
];
const TEAMS = [1, 2, 3, 4].map((id) => ({ id, name: `Team ${id}`, short_name: `T${id}` }));

test('fixtures are grouped by gameweek, from each team\'s point of view', () => {
  const run = teamFixtures(FIXTURES, 1, 1, 2);
  assert.equal(run[0].matches.length, 1);
  assert.deepEqual(run[0].matches[0], { opponent: 2, home: true, difficulty: 2 });
  assert.equal(run[1].matches.length, 2); // double
  assert.deepEqual(run[1].matches[1], { opponent: 2, home: false, difficulty: 3 });
});

test('a blank gameweek has no matches and scores 0', () => {
  const run = teamFixtures(FIXTURES, 3, 1, 2);
  assert.equal(run[1].matches.length, 0);
  assert.equal(easeScore(run), 3); // GW1 difficulty 3 → 6 − 3 = 3, GW2 blank → 0
});

test('ease score: easier matches and doubles score higher', () => {
  // Team 1: GW1 diff 2 (4) + GW2 diff 2 (4) + diff 3 (3) = 11
  assert.equal(easeScore(teamFixtures(FIXTURES, 1, 1, 2)), 11);
});

test('table is sorted easiest run first and flags blanks and doubles', () => {
  const rows = fixtureTable(FIXTURES, TEAMS, 1, 2);
  assert.equal(rows[0].team.id, 1);
  assert.deepEqual(rows[0].doubles, [2]);
  const t3 = rows.find((r) => r.team.id === 3);
  assert.deepEqual(t3.blanks, [2]);
  assert.equal(rows.at(-1).team.id, 3);
});

test('summary lists blank and double teams for each gameweek', () => {
  const s = blankDoubleSummary(FIXTURES, [1, 2, 3, 4], 1, 2);
  assert.deepEqual(s[0], { gw: 1, blank: [], double: [] });
  assert.deepEqual(s[1].double.sort(), [1]);
  assert.deepEqual(s[1].blank, [3]);
});

test('postponed matches without a gameweek are listed', () => {
  assert.deepEqual(unscheduled(FIXTURES).map((f) => f.id), [5]);
});
