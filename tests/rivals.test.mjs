import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRivals, trimStandings, leaguesToFollow } from '../scripts/lib/rivals.mjs';
import { rivalOwnership, analyseLeague } from '../js/model/rivals.js';

const row = (entry, rank, total) => ({ entry, rank, total, entry_name: `Team ${entry}`, player_name: `Secret Person ${entry}`, event_total: 50, last_rank: rank });

test('small leagues: follow everyone except you', () => {
  const results = [row(1, 1, 900), row(2, 2, 890), row(3, 3, 880)];
  assert.deepEqual(pickRivals(results, 2).map((r) => r.entry), [1, 3]);
});

test('big leagues: the top 3 plus those closest to you', () => {
  const results = Array.from({ length: 30 }, (_, i) => row(i + 1, i + 1, 1000 - i));
  const picked = pickRivals(results, 20, 8).map((r) => r.rank);
  assert.equal(picked.length, 8);
  assert.ok([1, 2, 3].every((r) => picked.includes(r)));
  assert.ok(picked.includes(19) && picked.includes(21));
  assert.ok(!picked.includes(20)); // not yourself
});

test('saved league tables never include managers\' real names', () => {
  const data = { league: { id: 5, name: 'Work' }, standings: { has_next: false, results: [row(1, 1, 900), row(2, 2, 800)] } };
  const t = trimStandings(data, 2);
  assert.ok(!JSON.stringify(t).includes('Secret Person'));
  assert.equal(t.entries[1].me, true);
});

test('leagues to follow: config list wins, otherwise all small private leagues', () => {
  const mine = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];
  assert.deepEqual(leaguesToFollow(mine).map((l) => l.id), [1, 2]);
  assert.deepEqual(leaguesToFollow(mine, [2]).map((l) => l.id), [2]);
});

test('effective ownership counts the captain double', () => {
  const teams = [
    { picks: [{ element: 10, multiplier: 2, is_captain: true }, { element: 11, multiplier: 1 }] },
    { picks: [{ element: 10, multiplier: 1 }, { element: 12, multiplier: 0 }] },
  ];
  const own = rivalOwnership(teams);
  assert.equal(own.get(10).owners, 2);
  assert.equal(own.get(10).eo, 1.5); // (2 + 1) / 2 rivals
  assert.equal(own.get(10).captains, 1);
  assert.equal(own.get(12).eo, 0); // on the bench
});

test('league analysis: gaps, threats and differentials', () => {
  // 15 players: ids 1–15 are yours; rivals own 1–14 plus 99 (a popular player you lack).
  const positions = ['GKP', 'GKP', 'DEF', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD'];
  const playersById = new Map(positions.map((pos, i) => [i + 1, { id: i + 1, position: pos }]));
  playersById.set(99, { id: 99, position: 'FWD' });
  const gw = 16;
  const proj = new Map([...playersById.keys()].map((id) => [id, { gws: { [gw]: { xp: id === 99 ? 8 : 3, fixtures: [{ pPlay: 1 }] } } }]));
  const rivalPicks = [...Array(14).keys()].map((i) => ({ element: i + 1, multiplier: i < 11 ? 1 : 0 })).concat([{ element: 99, multiplier: 2, is_captain: true }]);
  const league = {
    id: 1, name: 'L', followed: [101, 102],
    entries: [
      { entry: 101, team: 'Leader', rank: 1, total: 950 },
      { entry: 7, team: 'Me', rank: 2, total: 900, me: true },
      { entry: 102, team: 'Third', rank: 3, total: 880 },
    ],
  };
  const managers = { 101: { picks: rivalPicks, chips_used: [] }, 102: { picks: rivalPicks, chips_used: [] } };
  const a = analyseLeague({
    league, managers, myIds: [...Array(15).keys()].map((i) => i + 1), playersById, proj, gw,
    chips: [{ id: 1, name: 'bboost', start_event: 1, stop_event: 19 }], W: { captainRiskAversion: 1.5 },
  });
  assert.equal(a.rows[0].gap, 50);
  assert.equal(a.rows[2].gap, -20);
  assert.equal(a.threats[0].id, 99);
  assert.equal(a.threats[0].eo, 2);
  assert.deepEqual(a.differentials.map((d) => d.id), [15]); // only you own player 15
  assert.deepEqual(a.rows[0].chipsLeft, ['bboost']);
});
