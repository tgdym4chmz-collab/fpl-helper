import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateTeam } from '../js/model/rating.js';
import { WEIGHTS } from '../config/weights.js';

// 2 GKP, 5 DEF, 5 MID, 3 FWD at £5.0m, each from a different club, plus better options.
let id = 0;
const mk = (position, now_cost, xp) => ({ id: ++id, team: id, position, now_cost, status: 'a', xp });
const squad = [
  ...['GKP', 'GKP'].map((p) => mk(p, 50, 2)),
  ...Array(5).fill('DEF').map((p) => mk(p, 50, 3)),
  ...Array(5).fill('MID').map((p) => mk(p, 50, 4)),
  ...Array(3).fill('FWD').map((p) => mk(p, 50, 4)),
];
const star = mk('MID', 50, 9);
const pricey = mk('FWD', 120, 12);
const players = [...squad, star, pricey];
const proj = new Map(players.map((p) => [p.id, { gws: { 1: { xp: p.xp } } }]));
const args = { squad, bank: 0, sellPrices: new Map(), players, proj, gws: [1], rules: { team_limit: 3 }, W: WEIGHTS };

test('rates against the best affordable squad and finds the best upgrade', () => {
  const r = rateTeam(args);
  assert.equal(r.budget, 750);
  assert.ok(r.score < 100 && r.score > 50);
  assert.equal(r.upgrades[0].in.id, star.id); // the £12.0m forward is too expensive
  assert.equal(r.upgrades.length, 1); // each replacement is suggested once
  assert.ok(Math.abs(r.upgrades[0].gain - 5) < 1e-9);
});

test('a squad that already has the best players scores 100', () => {
  const r = rateTeam({ ...args, players: squad });
  assert.equal(r.score, 100);
  assert.equal(r.upgrades.length, 0);
});
