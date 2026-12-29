// The planner: transfers, hits, chips and money, checked on a small made-up league
// where every player's expected points are set by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS } from '../config/weights.js';
import loadHighs from '../vendor/highs/highs.mjs';
import { solvePlan, pairMoves } from '../js/model/solver.js';
import { makeGameplan, lineupFor, planKey, starToCover, carryOver } from '../js/model/gameplan.js';

const highs = await loadHighs();
const W = { ...WEIGHTS, decisionHorizon: 3 };
const SHAPE = [['GKP', 3], ['GKP', 1], ['DEF', 4], ['DEF', 4], ['DEF', 4], ['DEF', 2], ['DEF', 1], ['MID', 6], ['MID', 5], ['MID', 4], ['MID', 3], ['MID', 1], ['FWD', 6], ['FWD', 4], ['FWD', 1]];

/** extra: [position, club, price, points (a number, or a list per gameweek)] */
function world(extra = [], { from = 10, weeks = 3 } = {}) {
  const make = (id, position, team, now_cost, xp) => ({ id, position, team, now_cost, xp, web_name: `P${id}`, can_select: true, status: 'a' });
  const squad = SHAPE.map(([pos, xp], i) => make(i + 1, pos, i + 1, 50, xp));
  const players = [...squad, ...extra.map((e, i) => make(100 + i, ...e))];
  const gws = Array.from({ length: weeks }, (_, i) => from + i);
  const proj = new Map(players.map((p) => [p.id, {
    gws: Object.fromEntries(gws.map((g, i) => [g, { xp: Array.isArray(p.xp) ? p.xp[i] : p.xp, fixtures: [{ pPlay: 1 }] }])),
  }]));
  return { squad, players, proj, gws, sellPrices: new Map(squad.map((p) => [p.id, p.now_cost])), rules: { team_limit: 3, maxFt: 5 } };
}
const solve = (w, o = {}) => solvePlan(highs, { ...w, bank: 0, ft: 1, W, ...o });
const ids = (step) => step.moves.map((m) => m.in.id);

test('buys a clear upgrade, and leaves the squad alone when there is none', () => {
  assert.deepEqual(ids(solve(world([['MID', 20, 50, 9]])).steps[0]), [100]);
  const calm = solve(world([['MID', 20, 50, 2]]));
  assert.ok(calm.steps.every((s) => !s.moves.length));
  assert.equal(calm.ftAfter, 4); // 1 + three saved weeks
});

test('never spends more than you have, using your selling price', () => {
  const w = world([['MID', 20, 60, 9]]);
  assert.ok(solve(w, { bank: 9 }).steps.every((s) => !s.moves.length));
  assert.deepEqual(ids(solve(w, { bank: 10 }).steps[0]), [100]);
});

test('sells a cheap bench player to help pay for a star (the old search missed these)', () => {
  const w = world([['FWD', 20, 95, 15], ['DEF', 21, 5, 0.9]]);
  const s = solve(w, { ft: 2 }).steps[0];
  assert.deepEqual(ids(s).sort(), [100, 101]);
  assert.ok(s.bank >= 0);
});

test('keeps to 3 players per club', () => {
  const w = world([['MID', 20, 50, 9], ['MID', 20, 50, 9], ['MID', 20, 50, 9], ['FWD', 20, 50, 9]]);
  for (const s of solve(w, { ft: 5 }).steps) assert.ok(s.squad.filter((p) => p.team === 20).length <= 3);
});

test('takes a hit only when it clearly pays, and never more than the weekly limit', () => {
  const small = world([['MID', 20, 50, 9], ['FWD', 21, 50, 5]]);
  assert.equal(solve(small).steps[0].hits, 0);
  const big = solve(world([['MID', 20, 50, 20], ['FWD', 21, 50, 20], ['DEF', 22, 50, 20]]));
  assert.equal(big.steps[0].hits, 1);
  assert.equal(big.steps[0].hitCost, 4);
});

test('a Free Hit week makes no transfers and keeps your free ones without adding one', () => {
  const r = solve(world([['MID', 20, 50, 9]]), { ft: 2, chips: { 10: 'freehit' } });
  assert.equal(r.steps[0].moves.length, 0);
  assert.equal(r.steps[1].ftBefore, 2);
});

test('your own wishes are followed: get a player, keep a player', () => {
  const w = world([['MID', 20, 50, 2], ['FWD', 21, 50, 9]]);
  assert.ok(solve(w, { force: { in: [100] } }).steps[0].squad.some((p) => p.id === 100));
  const kept = solve(w, { ft: 5, force: { keep: w.squad.map((p) => p.id) } });
  assert.ok(kept.steps.every((s) => !s.moves.length));
});

test('sales are matched with buys in the same position', () => {
  const p = (id, position, now_cost) => ({ id, position, now_cost });
  const m = pairMoves([p(1, 'MID', 50), p(2, 'FWD', 90)], [p(3, 'FWD', 80), p(4, 'MID', 60)]);
  assert.deepEqual(m.map((x) => [x.out.id, x.in.id]), [[2, 3], [1, 4]]);
});

const FREE_HIT = [{ id: 1, name: 'freehit', number: 1, start_event: 2, stop_event: 19 }];
const plan = (w, o = {}) => makeGameplan(highs, {
  ...w, bank: 0, ft: 1, gw: w.gws[0], W, chipDefs: FREE_HIT, chipsUsed: [], ...o,
});

test('an expiring Free Hit is played in whichever week scores most, with its full team', () => {
  // Two players are superb in GW19 only.
  const w = world([['MID', 20, 50, [1, 25, 1]], ['FWD', 21, 50, [1, 25, 1]], ['DEF', 22, 50, [1, 25, 1]]], { from: 18 });
  const g = plan(w);
  const fh = g.weeks.find((x) => x.chip === 'freehit');
  assert.equal(fh.gw, 19);
  assert.equal(new Set([...fh.starters, ...fh.bench]).size, 15);
  for (const id of [100, 101, 102]) assert.ok(fh.starters.includes(id));
  assert.equal(fh.moves.length, 0); // never "transfer and Free Hit" in the same week
  assert.equal(g.chips[0].gw, 19);
  assert.equal(g.options.filter((o) => o.chosen).length, 1);
});

test('a chip you have already played this week stays put', () => {
  const g = plan(world([['MID', 20, 50, [1, 25, 1]]], { from: 18 }), { force: { chipNow: 'freehit' } });
  assert.equal(g.weeks[0].chip, 'freehit');
});

test("a popular rival player is covered when it's nearly free, but not when it's expensive in points", () => {
  const cover = { id: 100, owners: 9, captains: 5, of: 10 };
  const near = plan(world([['FWD', 20, 50, 4.2]]), { chipDefs: [], cover });
  assert.equal(near.cover.used, true);
  assert.ok(near.weeks.some((x) => x.moves.some((m) => m.in === 100)));
  const far = plan(world([['GKP', 20, 50, 0.1], ['FWD', 21, 50, 0]]), { chipDefs: [], cover: { ...cover, id: 101 }, W: { ...W, coverMargin: 0.1 } });
  assert.equal(far.cover?.used, false);
});

test('the player most rivals own is found only when enough of them do', () => {
  const m = (els, cap) => ({ picks: els.map((e) => ({ element: e, is_captain: e === cap })) });
  const squad = [{ id: 1 }];
  assert.deepEqual(starToCover({ managers: { a: m([1, 9], 9), b: m([9, 2], 2), c: m([9, 3], 9) } }, squad, W), { id: 9, owners: 3, captains: 2, of: 3 });
  assert.equal(starToCover({ managers: { a: m([1, 9], 9), b: m([2], 2), c: m([3], 3) } }, squad, W), null);
  assert.equal(starToCover(null, squad, W), null);
});

test('Bench Boost and Triple Captain add the right points', () => {
  const w = world();
  const base = lineupFor(w.squad, w.proj, 10, W);
  const bench = base.bench.reduce((a, id) => a + w.proj.get(id).gws[10].xp, 0);
  assert.ok(Math.abs(lineupFor(w.squad, w.proj, 10, W, 'bboost').xp - base.xp - bench) < 1e-9);
  assert.ok(Math.abs(lineupFor(w.squad, w.proj, 10, W, '3xc').xp - base.xp - 6) < 1e-9);
});

test('the saved plan is only reused when nothing has changed', () => {
  const w = world();
  const a = { gw: 10, squad: w.squad, bank: 5, ft: 1, sellPrices: w.sellPrices, updatedAt: 'x', W };
  assert.equal(planKey(a), planKey({ ...a, squad: [...w.squad].reverse() }));
  assert.notEqual(planKey(a), planKey({ ...a, ft: 2 }));
  assert.notEqual(planKey(a), planKey({ ...a, news: { 3: 'out' } }));
  assert.notEqual(planKey(a), planKey({ ...a, W: { ...W, hitCost: 5 } }));
});

test('level options: the plan stays with last time, but moves when something is clearly better', () => {
  const level = world([['MID', 20, 50, [9, 9, 1]]], { from: 18 });
  const at = (w, prevChips) => plan(w, { force: { prevChips } }).weeks.find((x) => x.chip === 'freehit').gw;
  assert.equal(at(level, { 18: 'freehit' }), 18);
  assert.equal(at(level, { 19: 'freehit' }), 19);
  const clear = world([['MID', 20, 50, [1, 25, 1]], ['FWD', 21, 50, [1, 25, 1]]], { from: 18 });
  assert.equal(at(clear, { 18: 'freehit' }), 19);
});

test('your own chip choice is followed: a week you pick, or not at all', () => {
  const w = world([['MID', 20, 50, [1, 25, 1]]], { from: 18 });
  const chips = (choice) => plan(w, { force: { chipAt: { 'freehit-2': choice } } }).weeks.filter((x) => x.chip).map((x) => x.gw);
  assert.deepEqual(chips(18), [18]);
  assert.deepEqual(chips('hold'), []);
});

test('only a plan for the same gameweek is carried over', () => {
  const old = { gw: 18, cover: { used: true }, weeks: [{ gw: 18, chip: 'freehit', moves: [], starters: [1], bench: [2] }, { gw: 19, chip: null, moves: [{ out: 3, in: 4 }], starters: [], bench: [] }] };
  assert.deepEqual(carryOver(old, 18), { prefer: [4], preferTeam: [1, 2], prevChips: { 18: 'freehit' }, prevCover: true });
  assert.deepEqual(carryOver(old, 19), {});
  assert.deepEqual(carryOver(null, 19), {});
});
