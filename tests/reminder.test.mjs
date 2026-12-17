import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideReminder, formatAdvice, marker, readMarker } from '../scripts/lib/reminder.mjs';

const deadline = '2026-12-19T11:00:00Z';
const at = (s) => new Date(s);

test('no reminder more than about a day before the deadline', () => {
  assert.equal(decideReminder({ now: at('2026-12-18T07:00:00Z'), deadline, issue: null, fingerprint: 'a' }), 'none');
});

test('first reminder about a day before', () => {
  assert.equal(decideReminder({ now: at('2026-12-18T10:00:00Z'), deadline, issue: null, fingerprint: 'a' }), 'create');
});

test('an update only when the advice changes, and not too often', () => {
  const issue = { posts: [{ kind: 'create', fp: 'a', at: '2026-12-18T10:00:00Z' }] };
  assert.equal(decideReminder({ now: at('2026-12-18T14:00:00Z'), deadline, issue, fingerprint: 'a' }), 'none');
  assert.equal(decideReminder({ now: at('2026-12-18T14:00:00Z'), deadline, issue, fingerprint: 'b' }), 'update');
  assert.equal(decideReminder({ now: at('2026-12-18T11:00:00Z'), deadline, issue, fingerprint: 'b' }), 'none'); // only 1 hour later
});

test('one final check about 3 hours before, then nothing', () => {
  const issue = { posts: [{ kind: 'create', fp: 'a', at: '2026-12-18T10:00:00Z' }] };
  assert.equal(decideReminder({ now: at('2026-12-19T08:30:00Z'), deadline, issue, fingerprint: 'a' }), 'final');
  issue.posts.push({ kind: 'final', fp: 'a', at: '2026-12-19T08:30:00Z' });
  assert.equal(decideReminder({ now: at('2026-12-19T09:30:00Z'), deadline, issue, fingerprint: 'a' }), 'none');
});

test('nothing after the deadline has passed', () => {
  assert.equal(decideReminder({ now: at('2026-12-19T11:30:00Z'), deadline, issue: null, fingerprint: 'a' }), 'none');
});

test('hidden markers round-trip', () => {
  const m = marker({ gw: 16, kind: 'create', fp: 'x|y' });
  assert.deepEqual(readMarker(`Some text\n\n${m}`), { gw: 16, kind: 'create', fp: 'x|y' });
  assert.equal(readMarker('no marker here'), null);
});

test('checklist text includes transfers, captain, chip warning and players to watch', () => {
  const advice = {
    gw: 16, deadline, ft: 2, bank: 18,
    transfers: { n: 1, hits: 0, hitCost: 0, moves: [{ outName: 'Giles', inName: 'Silva', inTeam: 'BOU', price: 52 }], gain1: 2.1, gain3: 3.3, gain6: 5.7 },
    lineup: {
      formation: '3-4-3', projected: 60.7,
      starters: [{ name: 'Verbruggen', position: 'GKP' }, { name: 'Hill', position: 'DEF' }],
      bench: [{ name: 'Raya' }, { name: 'Palmer' }],
      captain: { name: 'Groß', xp: 5.9 }, vice: { name: 'Hill', xp: 5.8 },
    },
    chips: [{ name: 'freehit', label: 'Free Hit', start: 2, stop: 19, gw: 17, value: 4.7, hold: false }],
    flagged: [{ name: 'Calvert-Lewin', news: 'Knock - 75% chance of playing', chance: 75 }],
  };
  const text = formatAdvice(advice, { mention: 'someone', events: [{ id: 19, deadline_time: '2027-01-01T18:30:00Z' }] });
  assert.match(text, /Sell \*\*Giles\*\*, buy \*\*Silva\*\* \(BOU, £5\.2m\)/);
  assert.match(text, /\*\*Captain:\*\* Groß/);
  assert.match(text, /Free Hit\*\* must be played by the \*\*GW19\*\* deadline \(Fri 1 Jan, 18:30\)/);
  assert.match(text, /Planned: Free Hit → GW17/);
  assert.match(text, /Calvert-Lewin/);
  assert.doesNotMatch(text, /75% chance of playing \(75%/);
});
