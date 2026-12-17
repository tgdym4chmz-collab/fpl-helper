import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS } from '../config/weights.js';
import { suggestTransfers, clubLimitOk, affordable, hitsFor, freeTransfersNextWeek } from '../js/model/transfers.js';

// Builds a tiny world where every player's expected points are set by hand.
let nextId = 1;
function player(position, team, cost, xp) {
  return { id: nextId++, position, team, now_cost: cost, can_select: true, status: 'a', xp };
}
function world(extraPool = []) {
  nextId = 1;
  const squad = [
    player('GKP', 1, 45, 3), player('GKP', 2, 40, 1),
    player('DEF', 3, 50, 4), player('DEF', 4, 50, 4), player('DEF', 5, 50, 4), player('DEF', 6, 45, 2), player('DEF', 7, 40, 1),
    player('MID', 8, 80, 6), player('MID', 9, 70, 5), player('MID', 10, 60, 4), player('MID', 11, 55, 3), player('MID', 12, 45, 1),
    player('FWD', 13, 90, 6), player('FWD', 14, 70, 4), player('FWD', 15, 45, 1),
  ];
  const pool = extraPool.map((f) => f());
  const players = [...squad, ...pool];
  const gws = [1, 2, 3, 4, 5, 6];
  const proj = new Map(players.map((p) => [p.id, {
    total: p.xp * 6,
    gws: Object.fromEntries(gws.map((gw) => [gw, { xp: p.xp, fixtures: [{ pPlay: p.xp > 0 ? 1 : 0 }] }])),
  }]));
  const sellPrices = new Map(squad.map((p) => [p.id, p.now_cost]));
  return { squad, pool, players, proj, gws, sellPrices };
}
const run = (w, { bank = 0, ft = 1, W = WEIGHTS } = {}) => suggestTransfers({
  squad: w.squad, bank, ft, sellPrices: w.sellPrices, players: w.players, proj: w.proj, gws: w.gws, W,
  rules: { team_limit: 3, maxFt: 5 },
});

test('basic rule helpers', () => {
  assert.equal(hitsFor(2, 1), 1);
  assert.equal(hitsFor(1, 2), 0);
  assert.equal(freeTransfersNextWeek(2, 0, 5), 3);
  assert.equal(freeTransfersNextWeek(5, 0, 5), 5); // capped: rolling a 6th is impossible
  assert.equal(freeTransfersNextWeek(1, 3, 5), 1);
  assert.ok(clubLimitOk([{ team: 1 }, { team: 1 }, { team: 1 }]));
  assert.ok(!clubLimitOk([{ team: 1 }, { team: 1 }, { team: 1 }, { team: 1 }]));
  const s = new Map([[1, 50]]);
  assert.ok(affordable(5, [{ out: { id: 1 }, in: { now_cost: 55 } }], s));
  assert.ok(!affordable(4, [{ out: { id: 1 }, in: { now_cost: 55 } }], s));
});

test('finds a clear upgrade and recommends making it', () => {
  const w = world([() => player('MID', 16, 55, 8)]); // a cheap star midfielder
  const r = run(w, { bank: 10, ft: 1 });
  assert.equal(r.choice.n, 1);
  const m = r.choice.result.moves[0];
  assert.equal(m.in.id, 16);
  assert.equal(m.out.position, 'MID');
  assert.ok(r.choice.result.gain1 > 0);
});

test('never suggests a player you cannot afford', () => {
  const w = world([() => player('MID', 16, 150, 12)]);
  const r = run(w, { bank: 0, ft: 1 });
  assert.ok(r.singles.every((s) => s.moves[0].in.id !== 16));
});

test('respects the 3-per-club limit', () => {
  // Three of the squad already play for club 3; a great club-3 forward is off limits.
  const w = world([() => player('FWD', 3, 45, 9)]);
  w.squad[3].team = 3; w.squad[4].team = 3; // DEFs now club 3 too (3 in total)
  const r = run(w, { bank: 20, ft: 1 });
  assert.ok(r.singles.every((s) => s.moves.every((m) => m.in.team !== 3 || m.out.team === 3)));
});

test('only swaps players in the same position', () => {
  const w = world([() => player('FWD', 16, 45, 9)]);
  const r = run(w, { bank: 20, ft: 2 });
  for (const s of r.singles) assert.equal(s.moves[0].in.position, s.moves[0].out.position);
});

test('rolls when the best move is only a small gain', () => {
  // Bench midfielder upgraded from 1 to 1.1 pts: not worth a free transfer.
  const w = world([() => player('MID', 16, 45, 1.1)]);
  const r = run(w, { bank: 0, ft: 1 });
  assert.equal(r.choice.n, 0);
});

test('a points hit is only taken when the gain beats it', () => {
  const small = world([() => player('MID', 16, 55, 4.5), () => player('FWD', 17, 45, 2.5)]);
  assert.ok(run(small, { bank: 20, ft: 1 }).choice.n < 2);
  const big = world([() => player('MID', 16, 55, 9), () => player('FWD', 17, 45, 9)]);
  const r = run(big, { bank: 20, ft: 1 });
  assert.equal(r.choice.n, 2);
  assert.equal(r.choice.hits, 1);
});

test('with 5 free transfers banked, a small gain is worth taking (use it or lose it)', () => {
  const w = world([() => player('MID', 16, 45, 1.5)]);
  assert.equal(run(w, { bank: 0, ft: 1 }).choice.n, 0);
  assert.ok(run(w, { bank: 0, ft: 5 }).choice.n >= 1);
});
