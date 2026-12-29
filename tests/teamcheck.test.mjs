import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS as W } from '../config/weights.js';
import loadHighs from '../vendor/highs/highs.mjs';
import { plain, alike, matchTeam, teamProblem, asPicked, averageWeek, checkTeam } from '../js/model/teamcheck.js';

const teams = [[1, 'ARS'], [2, 'FUL'], [3, 'CHE'], [4, 'IPS']].map(([id, short_name]) => ({ id, short_name }));
const fixtures = [{ event: 5, team_h: 2, team_a: 1 }, { event: 5, team_h: 4, team_a: 3 }];
const P = (id, web_name, position, team, o = {}) => ({ id, web_name, first_name: 'A', second_name: web_name, position, team, now_cost: 50, selected_by_percent: '1', ...o });
const players = [P(1, 'Ødegaard', 'MID', 1), P(2, 'Palmer', 'MID', 3, { selected_by_percent: '30' }), P(3, 'Palmer', 'GKP', 4), P(4, 'Van den Berg', 'DEF', 1), P(5, 'Kusi-Asare', 'FWD', 2)];
const at = (text, x0, y, pass = 1) => ({ text, x0, x1: x0 + text.length * 12, y, h: 20, pass });

test('names survive accents and misread letters', () => {
  assert.equal(plain('Ødegaard'), plain('@degaard'));
  assert.equal(plain('Muharemović'), 'muharemovic');
  assert.equal(alike('palmer', 'palmer'), 1);
  assert.ok(alike('haziand', 'haaland') > 0.55);
  assert.ok(alike('konsa', 'thiago') < 0.4);
});

test('a screenshot is matched, telling apart players with the same name by fixture', () => {
  const words = [
    at('@degaard', 100, 500), at('FUL', 105, 535), at('(A)', 150, 535),
    at('Van', 300, 500), at('den', 345, 500), at('Berg', 390, 500), at('FUL', 335, 535), at('(A)', 380, 535),
    at('Palmer', 600, 500), at('IPS', 605, 535), at('(A)', 650, 535),
    at('Palmer', 100, 900), at('CHE', 105, 935), at('(H)', 150, 935),
    at('Kusi-Asare', 400, 900), at('ARS', 420, 935), at('(H)', 465, 935),
    at('Pick', 400, 50), at('Team', 460, 50), at('Deadline:', 300, 100),
    at('Palmer', 602, 501, 2), // the second reading finds the same label again
  ];
  const r = matchTeam(words, { players, teams, fixtures, gw: 5 });
  assert.deepEqual(r.starters.sort(), [1, 2, 4]);
  assert.deepEqual(r.bench, [3, 5]);
});

test('says what is missing from a team', () => {
  assert.equal(teamProblem([]), 'Add 2 goalkeepers, 5 defenders, 5 midfielders, 3 forwards.');
  const full = ['GKP', 'GKP', ...Array(5).fill('DEF'), ...Array(5).fill('MID'), ...Array(3).fill('FWD')].map((position) => ({ position }));
  assert.equal(teamProblem(full), null);
  assert.equal(teamProblem(full.slice(0, 14)), 'Add 1 forward.');
});

test('scores a team as picked, and finds the best swaps you can afford', async () => {
  const xps = [['GKP', 3], ['GKP', 1], ['DEF', 4], ['DEF', 4], ['DEF', 4], ['DEF', 2], ['DEF', 1], ['MID', 6], ['MID', 5], ['MID', 4], ['MID', 3], ['MID', 1], ['FWD', 6], ['FWD', 4], ['FWD', 1]];
  const make = (id, position, team, now_cost, xp) => ({ id, position, team, now_cost, xp, web_name: `P${id}`, can_select: true, status: 'a' });
  const squad = xps.map(([pos, xp], i) => make(i + 1, pos, i + 1, 50, xp));
  const all = [...squad, make(100, 'MID', 20, 50, 9), make(101, 'FWD', 21, 90, 30), make(102, 'DEF', 22, 50, 6)];
  const proj = new Map(all.map((p) => [p.id, { gws: { 5: { xp: p.xp, fixtures: [{ pPlay: 1 }] }, 6: { xp: 0, fixtures: [] } } }]));
  assert.equal(asPicked([1, 8], 8, proj, 5), 3 + 12);
  assert.equal(averageWeek(proj, [5, 6]).get(8).gws[5].xp, 3);
  const r = checkTeam(await loadHighs(), { squad, mine: squad, bank: 0, sellPrices: new Map(squad.map((p) => [p.id, 50])), players: all, proj, gw: 5, W, rules: { team_limit: 3 } });
  assert.deepEqual(r.swaps[0].moves.map((m) => m.in), [100]);
  assert.deepEqual(r.swaps[1].moves.map((m) => m.in).sort(), [100, 102]);
  assert.ok(!r.swaps.flatMap((s) => s.moves).some((m) => m.in === 101)); // too dear
  assert.ok(r.best >= r.swaps.at(-1).xp && r.swaps.at(-1).xp > r.lineup.xp);
});
