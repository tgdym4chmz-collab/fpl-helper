import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS } from '../config/weights.js';
import { fitByPrice, priorFor } from '../js/model/xp.js';
import {
  poissonAtLeast, expectedConcededDeductions, returnDateFromNews, availability,
  buildModel, projectPlayer,
} from '../js/model/xp.js';

const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) < tol, `${a} is not close to ${b}`);

// This season's scoring, as the FPL game data gives it.
const SCORING = {
  long_play: 2, short_play: 1, assists: 3, saves: 1, bonus: 1, yellow_cards: -1, red_cards: -3,
  goals_scored: { GKP: 10, DEF: 6, MID: 5, FWD: 4 },
  clean_sheets: { GKP: 4, DEF: 4, MID: 1, FWD: 0 },
  goals_conceded: { GKP: -1, DEF: -1, MID: 0, FWD: 0 },
  defensive_contribution: { GKP: 0, DEF: 2, MID: 2, FWD: 2 },
};

// Two identical teams that have each played 10 matches, scoring and conceding 1.4 a game.
function makeWorld(playerOverrides = {}) {
  const teams = [{ id: 1, name: 'Home FC', short_name: 'HOM' }, { id: 2, name: 'Away FC', short_name: 'AWA' }];
  const fixtures = [];
  for (let i = 0; i < 10; i++) {
    fixtures.push({ id: i, event: i + 1, team_h: i % 2 ? 2 : 1, team_a: i % 2 ? 1 : 2, team_h_score: 1, team_a_score: 2, finished: true, started: true });
  }
  fixtures[0].team_h_score = 2; fixtures[0].team_a_score = 0; // total goals: 28 over 20 team-matches = 1.4 a game
  fixtures.push({ id: 99, event: 11, team_h: 1, team_a: 2, finished: false, started: false });
  const base = {
    id: 10, team: 1, position: 'MID', status: 'a', news: '', chance_of_playing_next_round: null,
    minutes: 900, starts: 10, expected_goals: 3, expected_assists: 2, defensive_contribution: 50,
    bonus: 5, saves: 0, yellow_cards: 1, red_cards: 0, expected_goals_conceded: 14,
  };
  const keeper = (id, team) => ({ ...base, id, team, position: 'GKP', expected_goals: 0, expected_assists: 0, expected_goals_conceded: 14, saves: 30, defensive_contribution: 0 });
  const filler = (id, team) => ({ ...base, id, team, position: 'FWD', expected_goals: 11, expected_assists: 0 });
  const players = [{ ...base, ...playerOverrides }, keeper(20, 1), keeper(21, 2), filler(30, 1), filler(31, 2)];
  const bootstrap = {
    teams, players, scoring: SCORING,
    events: [{ id: 11, deadline_time: '2026-12-19T11:00:00Z' }, { id: 12, deadline_time: '2026-12-26T11:00:00Z' }],
  };
  const recent = { gameweeks: [], fields: ['gw', 'minutes', 'starts', 'points', 'xg', 'xa', 'xgc', 'dc', 'bps', 'bonus', 'fixtures'], players: {} };
  return { bootstrap, fixtures, recent };
}

test('Poisson helpers', () => {
  near(poissonAtLeast(1, 1), 1 - Math.exp(-1));
  near(poissonAtLeast(2, 0), 1);
  // floor(G/2) for G ~ Poisson(1): P(2)+P(3) count 1, P(4)+P(5) count 2...
  const p = (k) => Math.exp(-1) / [1, 1, 2, 6, 24, 120][k];
  near(expectedConcededDeductions(1), p(2) + p(3) + 2 * (p(4) + p(5)), 0.005); // the rest (6+ goals) is tiny
});

test('reads return dates from injury news, across the new year', () => {
  const d = returnDateFromNews('Calf injury - Expected back 26 Dec', '2026-12-17T15:30:00Z');
  assert.equal(d.toISOString().slice(0, 10), '2026-12-26');
  const j = returnDateFromNews('Suspended until 03 Jan', '2026-12-20T10:00:00Z');
  assert.equal(j.toISOString().slice(0, 10), '2027-01-03');
  assert.equal(returnDateFromNews('Knee injury - Unknown return date', '2026-12-17'), null);
});

test('availability follows the flags and news', () => {
  const model = { W: WEIGHTS };
  assert.equal(availability(model, { status: 'a', chance_of_playing_next_round: null }, 0), 1);
  assert.equal(availability(model, { status: 'd', chance_of_playing_next_round: 75 }, 0), 0.75);
  assert.equal(availability(model, { status: 'd', chance_of_playing_next_round: 75 }, 1), 1); // recovers
  assert.equal(availability(model, { status: 'u', chance_of_playing_next_round: 0 }, 3), 0); // left the club
  assert.equal(availability(model, { status: 'i', chance_of_playing_next_round: 0, news: 'Knee injury - Unknown return date' }, 5), 0);
  const giles = { status: 'i', chance_of_playing_next_round: 0, news: 'Calf injury - Expected back 26 Dec', news_added: '2026-12-17T15:30:00Z' };
  assert.equal(availability(model, giles, 0, '2026-12-19T11:00:00Z'), 0);
  assert.equal(availability(model, giles, 1, '2026-12-27T11:00:00Z'), 0.75);
});

test('a nailed player against an average team gets about the right points', () => {
  const world = makeWorld();
  // This checks the arithmetic, so it uses a light small-sample pull (the real setting is tuned by the backtest).
  const model = buildModel(world, { ...WEIGHTS, shrinkMinutes: 450 });
  const r = projectPlayer(model, world.bootstrap.players[0], 11, 11);
  const f = r.gws[11].fixtures[0];
  assert.equal(r.gws[11].fixtures.length, 1);
  near(r.mins.pStart, 1);
  // 90-minute starter: almost all of the 2 appearance points
  assert.ok(f.parts.appearance > 1.9 && f.parts.appearance <= 2);
  // Midfield goals: 3 xG in 900 mins = 0.3 per 90, × 5 pts, nudged up for playing at home
  assert.ok(f.parts.goals > 1.4 && f.parts.goals < 1.8, `goals ${f.parts.goals}`);
  near(f.parts.saves, 0);
  assert.ok(r.total > 3 && r.total < 6, `total ${r.total}`);
});

test('an injured player scores 0, and a blank gameweek scores 0', () => {
  const world = makeWorld({ status: 'i', chance_of_playing_next_round: 0, news: 'Knee injury - Unknown return date' });
  const model = buildModel(world, WEIGHTS);
  const r = projectPlayer(model, world.bootstrap.players[0], 11, 12); // no GW12 fixture: blank
  assert.equal(r.gws[11].xp, 0);
  assert.equal(r.gws[12].fixtures.length, 0);
  assert.equal(r.gws[12].xp, 0);
});

test('a doubtful player is worth less than a fit one', () => {
  const fit = makeWorld();
  const doubt = makeWorld({ status: 'd', chance_of_playing_next_round: 50 });
  const a = projectPlayer(buildModel(fit, WEIGHTS), fit.bootstrap.players[0], 11, 11).total;
  const b = projectPlayer(buildModel(doubt, WEIGHTS), doubt.bootstrap.players[0], 11, 11).total;
  near(b, a / 2, 0.01);
});

test('a goalkeeper earns save points and loses points for goals conceded', () => {
  const world = makeWorld();
  const model = buildModel(world, WEIGHTS);
  const gk = world.bootstrap.players.find((p) => p.id === 20);
  const f = projectPlayer(model, gk, 11, 11).gws[11].fixtures[0];
  assert.ok(f.parts.saves > 0.5);
  assert.ok(f.parts.conceded < 0);
  assert.ok(f.parts.cleanSheet > 0.5 && f.parts.cleanSheet < 4);
});

test('a new player starts from what players at the same price do, not the average', () => {
  const regs = [50, 60, 70, 80, 100, 120].map((now_cost) => ({ position: 'FWD', now_cost, minutes: 1500, expected_goals: (now_cost / 200) * (1500 / 90) }));
  const model = { W: { pricePrior: 1 }, prior: { FWD: { xg: 0.4, xa: 0.1, bonus: 0.2, saves: 0, dc: 0 } }, priceFit: { FWD: fitByPrice(regs) } };
  const at = (now_cost, m = model) => priorFor(m, { position: 'FWD', now_cost }).xg;
  assert.ok(Math.abs(at(120) - 0.6) < 1e-9);
  assert.ok(Math.abs(at(50) - 0.25) < 1e-9);
  assert.equal(at(200), at(120)); // no guessing beyond the dearest regular
  assert.equal(at(120, { ...model, W: { pricePrior: 0 } }), 0.4);
});

// ---- "Will he start?" and other managers
const startWorld = (rows, over = {}, W = WEIGHTS) => {
  const teams = [{ id: 1, code: 1 }, { id: 2, code: 2 }];
  const fixtures = Array.from({ length: 9 }, (_, i) => ({ id: i, event: i + 1, team_h: 1, team_a: 2, finished: i < 8, started: i < 8, team_h_score: i < 8 ? 1 : null, team_a_score: i < 8 ? 1 : null, kickoff_time: new Date(Date.UTC(2026, 8, 1 + 7 * i)).toISOString() }));
  const p = { id: 5, team: 1, position: 'DEF', status: 'a', now_cost: 50, minutes: 360, starts: 4, selected_by_percent: 10, transfers_in_event: 0, transfers_out_event: 0, ...over };
  const recent = { gameweeks: [3, 4, 5, 6, 7, 8], fields: ['gw', 'minutes', 'starts'], players: { 5: rows.map((g) => [g, 90, 1]) } };
  const scoring = { long_play: 2, short_play: 1, clean_sheets: { DEF: 4 }, goals_scored: { DEF: 6 }, assists: 3 };
  return projectPlayer(buildModel({ bootstrap: { teams, players: [p], scoring, events: [], total_players: 1e6 }, fixtures, recent }, W), p, 9, 9);
};

test('who starts: the latest matches count most, and heavy selling lowers it', () => {
  const lately = startWorld([6, 7, 8]).mins.pStart;
  const before = startWorld([3, 4, 5]).mins.pStart;
  assert.ok(lately > before + 0.2, `${lately} v ${before}`);
  assert.ok(startWorld([6, 7, 8], { transfers_out_event: 30000 }).mins.pStart < lately);
});

test('"will start" uses the points he would get with a certain start', () => {
  const doubt = startWorld([3, 4, 5]);
  const sure = startWorld([3, 4, 5], { willStart: true });
  assert.ok(doubt.ifStarts > doubt.gws[9].xp + 0.5);
  assert.ok(Math.abs(sure.gws[9].xp - doubt.ifStarts) < 1e-9);
});

test('the ownership bonus, when switched on, is small and needs a player likely to play', () => {
  const on = { ...WEIGHTS, crowdTrust: 1 };
  const few = startWorld([6, 7, 8], { selected_by_percent: 1 }, on).gws[9].xp;
  const many = startWorld([6, 7, 8], { selected_by_percent: 60 }, on).gws[9].xp;
  assert.ok(many > few && many - few < 1);
  assert.equal(startWorld([6, 7, 8], { selected_by_percent: 60, status: 'u' }, on).gws[9].xp, 0);
});
