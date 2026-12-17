import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS } from '../config/weights.js';
import { seasonLabel, isSeasonComplete, seasonPhase, teamState, buildArchive } from '../js/model/season.js';
import { buildModel, projectPlayer, minutesProfile, priceStartGuess } from '../js/model/xp.js';
import { weeklyAdvice } from '../js/model/advice.js';

const ev = (id, o = {}) => ({ id, deadline_time: `2027-0${id < 9 ? 8 : 9}-${String(10 + id).padStart(2, '0')}T10:00:00Z`, finished: false, is_current: false, is_next: false, data_checked: false, ...o });

test('season label comes from the first deadline', () => {
  assert.equal(seasonLabel([ev(1)]), '2027/28');
  assert.equal(seasonLabel([{ deadline_time: '2026-08-14T17:30:00Z' }]), '2026/27');
  assert.equal(seasonLabel([{ deadline_time: '2099-08-14T17:30:00Z' }]), '2099/00');
  assert.equal(seasonLabel([]), null);
});

test('season phase: pre-season, live and finished', () => {
  assert.equal(seasonPhase([ev(1, { is_next: true }), ev(2)]), 'pre-season');
  assert.equal(seasonPhase([ev(1, { finished: true, is_current: true }), ev(2, { is_next: true })]), 'live');
  assert.equal(seasonPhase([ev(1, { finished: true }), ev(2, { finished: true, is_current: true })]), 'finished');
});

test('season is complete only when the last gameweek is final', () => {
  const done = [ev(1, { finished: true, data_checked: true }), ev(2, { finished: true, data_checked: false })];
  assert.equal(isSeasonComplete(done), false);
  done[1].data_checked = true;
  assert.equal(isSeasonComplete(done), true);
});

test('team state explains why there is no squad', () => {
  assert.equal(teamState({ teamId: null }, null), 'no-id');
  assert.equal(teamState({ teamId: 5, teamStatus: 'wrong-season' }, null), 'wrong-season');
  assert.equal(teamState({ teamId: 5 }, null), 'not-found');
  assert.equal(teamState({ teamId: 5, teamStatus: 'ok' }, { picks: [] }), 'no-squad');
  assert.equal(teamState({ teamId: 5, teamStatus: 'ok' }, { picks: [{ element: 1 }] }), 'ok');
});

test('weekly advice (and so the reminder) does nothing before there is a squad', () => {
  const bootstrap = { events: [ev(1, { is_next: true })], players: [], teams: [], rules: {} };
  assert.equal(weeklyAdvice({ bootstrap, fixtures: [], recent: {}, team: { picks: [] } }, WEIGHTS), null);
});

// ---- A tiny league at the start of a new season: nobody has played yet.
const SCORING = {
  long_play: 2, short_play: 1, assists: 3, saves: 1, bonus: 1, yellow_cards: -1, red_cards: -3,
  goals_scored: { GKP: 10, DEF: 6, MID: 5, FWD: 4 },
  clean_sheets: { GKP: 4, DEF: 4, MID: 1, FWD: 0 },
  goals_conceded: { GKP: -1, DEF: -1, MID: 0, FWD: 0 },
  defensive_contribution: { GKP: 0, DEF: 2, MID: 2, FWD: 2 },
};
const zero = { minutes: 0, starts: 0, expected_goals: 0, expected_assists: 0, defensive_contribution: 0, bonus: 0, saves: 0, yellow_cards: 0, red_cards: 0, expected_goals_conceded: 0 };
function newSeason() {
  const teams = [{ id: 1, code: 100, short_name: 'OLD' }, { id: 2, code: 200, short_name: 'UPS' }]; // 200 = promoted
  const players = [
    { id: 1, code: 7, team: 1, position: 'FWD', status: 'a', news: '', now_cost: 140, ...zero }, // a star from last season
    { id: 2, code: 8, team: 1, position: 'FWD', status: 'a', news: '', now_cost: 60, ...zero }, // new signing, no history
    { id: 3, code: 9, team: 2, position: 'GKP', status: 'a', news: '', now_cost: 45, ...zero },
  ];
  const bootstrap = { teams, players, scoring: SCORING, events: [ev(1, { is_next: true }), ev(2)] };
  const fixtures = [{ id: 1, event: 1, team_h: 1, team_a: 2, finished: false, started: false }];
  const recent = { gameweeks: [], fields: ['gw', 'minutes', 'starts', 'points', 'xg', 'xa', 'xgc', 'dc', 'bps', 'bonus', 'fixtures'], players: {} };
  return { bootstrap, fixtures, recent };
}
const lastSeason = {
  season: '2026/27', leagueAvg: 1.45,
  prior: {
    GKP: { xg: 0, xa: 0, dc: 0, saves: 3, bonus: 0.3, yc: 0.04, rc: 0 },
    DEF: { xg: 0.06, xa: 0.06, dc: 8, saves: 0, bonus: 0.2, yc: 0.2, rc: 0.01 },
    MID: { xg: 0.16, xa: 0.13, dc: 8.5, saves: 0, bonus: 0.33, yc: 0.2, rc: 0.01 },
    FWD: { xg: 0.45, xa: 0.05, dc: 4, saves: 0, bonus: 0.7, yc: 0.17, rc: 0.01 },
  },
  teams: { 100: { attack: 1.3, defence: 0.8 } },
  players: { 7: { pos: 'FWD', team: 100, teamMatches: 38, minutes: 3000, starts: 34, xg: 25, xa: 4, dc: 100, saves: 0, bonus: 30, yc: 3, rc: 0 } },
};

test('before GW1 with no snapshot: sensible defaults, not zero', () => {
  const w = newSeason();
  const model = buildModel(w, WEIGHTS);
  for (const p of w.bootstrap.players) {
    const pr = projectPlayer(model, p, 1, 1);
    assert.ok(Number.isFinite(pr.total) && pr.total > 0.5, `${p.id} projected ${pr.total}`);
  }
  assert.ok(minutesProfile(model, w.bootstrap.players[0]).pStart > minutesProfile(model, w.bootstrap.players[1]).pStart, 'dearer player more likely to start');
  assert.ok(priceStartGuess({ position: 'FWD', now_cost: 45 }) < priceStartGuess({ position: 'FWD', now_cost: 100 }));
});

test("before GW1 with last season's snapshot: the star and his club look strong, the promoted club weak", () => {
  const w = newSeason();
  const plain = buildModel(w, WEIGHTS);
  const model = buildModel({ ...w, lastSeason }, WEIGHTS);
  assert.ok(model.last);
  assert.ok(model.strength.get(1).attack > 1.1);
  assert.ok(model.strength.get(2).attack < 0.9 && model.strength.get(2).defence > 1.1);
  const star = w.bootstrap.players[0];
  assert.ok(projectPlayer(model, star, 1, 1).total > projectPlayer(plain, star, 1, 1).total + 1);
  assert.ok(minutesProfile(model, star).pStart > 0.85);
});

test("a snapshot from the current season is ignored (no double counting in the summer)", () => {
  const w = newSeason();
  const model = buildModel({ ...w, lastSeason: { ...lastSeason, season: '2027/28' } }, WEIGHTS);
  assert.equal(model.last, null);
});

test('as matches are played, this season takes over from last season', () => {
  const w = newSeason();
  // 20 matches in: he's started every one but scored little.
  w.bootstrap.players[0] = { ...w.bootstrap.players[0], minutes: 1800, starts: 20, expected_goals: 4 };
  for (let i = 0; i < 20; i++) w.fixtures.push({ id: 10 + i, event: 1, team_h: 1, team_a: 2, team_h_score: 1, team_a_score: 1, finished: true, started: true });
  const model = buildModel({ ...w, lastSeason }, WEIGHTS);
  const rates = projectPlayer(model, w.bootstrap.players[0], 2, 2).rates;
  assert.ok(rates.xg < 0.55 && rates.xg > 0.2, `xG per 90 ${rates.xg}`); // between this season (0.2) and last (0.75)
});

test('the end-of-season snapshot is keyed by permanent codes', () => {
  const w = newSeason();
  w.bootstrap.players[0] = { ...w.bootstrap.players[0], minutes: 900, starts: 10, expected_goals: 5, web_name: 'Star' };
  const model = buildModel(w, WEIGHTS);
  const a = buildArchive({ bootstrap: w.bootstrap, model, savedAt: 'x' });
  assert.equal(a.season, '2027/28');
  assert.deepEqual(Object.keys(a.players), ['7']); // only players who played
  assert.equal(a.players[7].xg, 5);
  assert.deepEqual(Object.keys(a.teams).sort(), ['100', '200']);
  assert.ok(a.prior.FWD.xg > 0);
});
