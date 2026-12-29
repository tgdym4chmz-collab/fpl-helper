import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideReminder, formatAdvice, marker, readMarker } from '../scripts/lib/reminder.mjs';
import { adviceFingerprint } from '../js/model/advice.js';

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

const P = (id, name, position, team = 'BOU', price = 50) => ({ id, name, position, team, price });
const WEEK = {
  gw: 18, chip: null, ftBefore: 2, hits: 0, hitCost: 0, xp: 58.2, formation: '3-4-3',
  moves: [{ out: P(1, 'Giles', 'DEF'), in: P(2, 'Silva', 'DEF', 'BOU', 52) }],
  starters: [P(3, 'Verbruggen', 'GKP'), P(2, 'Silva', 'DEF'), P(5, 'Haaland', 'FWD', 'MCI', 159)],
  bench: [P(6, 'Raya', 'GKP')], captain: P(5, 'Haaland', 'FWD'), vice: P(2, 'Silva', 'DEF'),
};
const ADVICE = { gw: 18, deadline, ft: 2, bank: 18, now: WEEK, ahead: [{ ...WEEK, gw: 19, chip: 'freehit' }, { ...WEEK, gw: 20, moves: [] }], chips: [],
  flagged: [{ name: 'Calvert-Lewin', news: 'Knock - 75% chance of playing' }] };

test('checklist text: transfers, captain, warnings and the weeks ahead', () => {
  const text = formatAdvice(ADVICE, { mention: 'someone' });
  assert.match(text, /Sell \*\*Giles\*\*, buy \*\*Silva\*\* \(BOU, £5\.2m\)/);
  assert.match(text, /Captain \*\*Haaland\*\*/);
  assert.match(text, /Calvert-Lewin/);
  assert.match(text, /GW19: Free Hit\n/);
  assert.match(text, /GW20: save the transfer/);
});

test('a Free Hit week never tells you to make transfers too, and lists the whole team', () => {
  const text = formatAdvice({ ...ADVICE, now: { ...WEEK, chip: 'freehit' } });
  assert.match(text, /Play your Free Hit/);
  assert.match(text, /Don't make normal transfers/);
  assert.doesNotMatch(text, /Sell \*\*/);
  for (const p of [...WEEK.starters, ...WEEK.bench]) assert.ok(text.includes(p.name), p.name);
});

test('the fingerprint changes when the chip, captain or team changes', () => {
  const a = adviceFingerprint(ADVICE);
  assert.notEqual(a, adviceFingerprint({ ...ADVICE, now: { ...WEEK, chip: 'freehit' } }));
  assert.notEqual(a, adviceFingerprint({ ...ADVICE, now: { ...WEEK, captain: WEEK.vice } }));
  assert.equal(a, adviceFingerprint({ ...ADVICE, bank: 99 }));
});
