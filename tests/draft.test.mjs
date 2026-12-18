import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateDraft } from '../js/model/draft.js';

let id = 0;
const mk = (position, now_cost, xp, team) => ({ id: ++id, team: team ?? id, position, now_cost, web_name: `P${id}`, xp });
const squad = [
  ...['GKP', 'GKP'].map((p) => mk(p, 45, 2)),
  ...Array(5).fill('DEF').map((p) => mk(p, 45, 3)),
  ...Array(5).fill('MID').map((p) => mk(p, 60, 4)),
  ...Array(3).fill('FWD').map((p) => mk(p, 70, 4)),
];
const star = mk('MID', 80, 9);
const other = mk('MID', 60, 6);
const all = [...squad, star, other];
const proj = new Map(all.map((p) => [p.id, { gws: { 1: { xp: p.xp }, 2: { xp: p.xp } } }]));
const base = { squad, bank: 20, ft: 1, maxFt: 5, sellPrices: new Map(), proj, gws: [1, 2], playersById: new Map(all.map((p) => [p.id, p])) };
const mid = squad.find((p) => p.position === 'MID');

test('no moves equals the no-transfer baseline', () => {
  const r = simulateDraft({ ...base, moves: [] });
  assert.equal(r.total, r.baseTotal);
  assert.equal(r.weeks[1].ftBefore, 2); // rolled
});

test('a transfer changes bank, points and free transfers; extra ones cost a hit', () => {
  const r = simulateDraft({ ...base, moves: [{ gw: 1, out: mid.id, in: star.id }] });
  assert.equal(r.weeks[0].bank, 0);
  assert.equal(r.weeks[0].hits, 0);
  // the star (9) becomes captain: +5 for him and +5 more doubled = +10 each week
  assert.ok(Math.abs(r.total - r.baseTotal - 20) < 1e-9);
  assert.equal(r.weeks[1].ftBefore, 1);
  const mid2 = squad.filter((p) => p.position === 'MID')[1];
  const h = simulateDraft({ ...base, bank: 100, moves: [{ gw: 1, out: mid.id, in: star.id }, { gw: 1, out: mid2.id, in: other.id }] });
  assert.equal(h.weeks[0].hits, 1);
  assert.equal(h.hitsTotal, 4);
});

test('moves you cannot afford are skipped with a reason', () => {
  const r = simulateDraft({ ...base, bank: 0, moves: [{ gw: 1, out: mid.id, in: star.id }] });
  assert.equal(r.weeks[0].moves.length, 0);
  assert.match(r.problems[0], /£2\.0m short/);
});
