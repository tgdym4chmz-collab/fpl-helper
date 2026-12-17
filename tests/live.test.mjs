import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveScore } from '../js/views/home.js';

test('live score: starters count, captain doubles, bench ignored, hits taken off', () => {
  const players = [1, 2, 3].map((id) => ({ id, web_name: `P${id}`, team: id }));
  const ctx = {
    currentEvent: { id: 5, finished: false, average_entry_score: 40 },
    team: {
      picks_event: 5,
      picks: [
        { element: 1, position: 1, multiplier: 2 }, // captain
        { element: 2, position: 2, multiplier: 1 },
        { element: 3, position: 12, multiplier: 0 }, // bench
      ],
      entry_history: { event_transfers_cost: 4 },
    },
    recent: { gameweeks: [5], fields: ['gw', 'minutes', 'starts', 'points'], players: { 1: [[5, 90, 1, 6]], 2: [[5, 90, 1, 2]], 3: [[5, 90, 1, 9]] } },
    fixtures: [
      { event: 5, team_h: 1, team_a: 3, finished: true },
      { event: 5, team_h: 2, team_a: 9, finished: false },
    ],
    playersById: new Map(players.map((p) => [p.id, p])),
  };
  const l = liveScore(ctx);
  assert.equal(l.points, 6 * 2 + 2 - 4);
  assert.equal(l.toPlay, 1); // player 2's match isn't finished
  assert.equal(l.average, 40);
});

test('no live score for a different gameweek', () => {
  assert.equal(liveScore({ currentEvent: { id: 6 }, team: { picks_event: 5, picks: [] }, recent: { gameweeks: [5] } }), null);
});
