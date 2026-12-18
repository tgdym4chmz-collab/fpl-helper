import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesPlayed, suspensionRisk, suspensionText } from '../js/model/discipline.js';

test('counts finished matches per club', () => {
  const n = matchesPlayed([{ team_h: 1, team_a: 2, finished: true }, { team_h: 2, team_a: 3, finished: true }, { team_h: 1, team_a: 3, finished: false }]);
  assert.equal(n.get(1), 1); assert.equal(n.get(2), 2); assert.equal(n.get(3), 1);
});

test('5 yellows by match 19, then 10 by match 32', () => {
  assert.deepEqual(suspensionRisk({ yellow_cards: 4 }, 15), { cards: 4, needed: 1, threshold: 5, ban: 1, matchesLeft: 4 });
  assert.equal(suspensionRisk({ yellow_cards: 4 }, 19).threshold, 10); // first cut-off has passed
  assert.equal(suspensionRisk({ yellow_cards: 6 }, 15).threshold, 10); // already served the first ban
  assert.equal(suspensionRisk({ yellow_cards: 9 }, 33).threshold, 15);
  assert.equal(suspensionRisk({ yellow_cards: 14 }, 38), null);
});

test('warning text only when close to a ban', () => {
  assert.match(suspensionText({ yellow_cards: 4 }, 15), /one more in the next 4 matches means a one-match ban/);
  assert.equal(suspensionText({ yellow_cards: 3 }, 15), '');
  assert.match(suspensionText({ yellow_cards: 9 }, 30), /2-match ban/);
});
