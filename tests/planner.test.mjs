import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planChips } from '../js/model/chips.js';
import { matchOutlook, goalsBand, cleanSheetBand, outlookTable, bestByPeriod } from '../js/model/fixtures.js';

const chip = (name, start, stop, id = `${name}${start}`) => ({ id, name, start_event: start, stop_event: stop });
const vals = (o) => Object.fromEntries(Object.entries(o).map(([gw, v]) => [gw, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { value: x }]))]));

// ---- Season-long chip planning
test('a chip whose window ends within the trusted weeks must be played', () => {
  const values = vals({ 20: { bboost: 5 }, 21: { bboost: 6 }, 22: { bboost: 4 } });
  const r = planChips([chip('bboost', 20, 22)], values, [20, 21, 22], { bboost: 50 }, 22);
  assert.equal(r.plan[0].gw, 21);
  assert.equal(r.plan[0].hold, false);
});

test('a chip that runs past the trusted weeks is held unless a week beats its hold value', () => {
  const flat = vals({ 20: { bboost: 6 }, 21: { bboost: 6 }, 30: { bboost: 7 } });
  assert.equal(planChips([chip('bboost', 20, 38)], flat, [20, 21, 30], { bboost: 12 }, 21).plan[0].hold, true);
});

test('an announced double gameweek far ahead is targeted, even beyond the trusted weeks', () => {
  const dgw = vals({ 20: { bboost: 6 }, 21: { bboost: 6 }, 33: { bboost: 15 } });
  const r = planChips([chip('bboost', 20, 38)], dgw, [20, 21, 33], { bboost: 12 }, 21);
  assert.equal(r.plan[0].gw, 33);
});

test('four second-half chips get four different weeks', () => {
  const v = {};
  for (let gw = 20; gw <= 38; gw++) v[gw] = { bboost: 5, '3xc': 5, freehit: 5, wildcard: 5 };
  v[33] = { bboost: 30, '3xc': 25, freehit: 20, wildcard: 5 }; // one big week: only one chip can have it
  const chips = [chip('bboost', 20, 38), chip('3xc', 20, 38), chip('freehit', 20, 38), chip('wildcard', 20, 38)];
  const gws = Object.keys(v).map(Number);
  const r = planChips(chips, vals(v), gws, { bboost: 0, '3xc': 0, freehit: 0, wildcard: 0 }, 38);
  const weeks = r.plan.map((p) => p.gw);
  assert.equal(new Set(weeks).size, 4);
  assert.equal(r.plan.find((p) => p.chip.name === 'bboost').gw, 33);
});

// ---- Model fixture ratings
const model = {
  W: { homeAdvantage: 1.1 },
  leagueAvg: 1.5,
  strength: new Map([[1, { attack: 1.4, defence: 0.7 }], [2, { attack: 0.7, defence: 1.3 }], [3, { attack: 1, defence: 1 }]]),
};

test('a strong team at home to a weak one: lots of goals, good clean sheet chance', () => {
  const o = matchOutlook(model, 1, 2, true);
  assert.ok(Math.abs(o.goalsFor - 1.5 * 1.4 * 1.3 * 1.1) < 1e-9);
  assert.ok(Math.abs(o.goalsAgainst - (1.5 * 0.7 * 0.7) / 1.1) < 1e-9);
  assert.ok(Math.abs(o.cleanSheet - Math.exp(-o.goalsAgainst)) < 1e-9);
  assert.equal(goalsBand(o.goalsFor), 1);
  assert.ok(cleanSheetBand(o.cleanSheet) <= 2);
  const away = matchOutlook(model, 2, 1, false);
  assert.equal(goalsBand(away.goalsFor), 5);
});

const teams = [{ id: 1, name: 'Strong', short_name: 'STR' }, { id: 2, name: 'Weak', short_name: 'WEA' }, { id: 3, name: 'Mid', short_name: 'MID' }];
const fixtures = [
  { event: 1, team_h: 1, team_a: 2, team_h_difficulty: 2, team_a_difficulty: 5 },
  { event: 2, team_h: 3, team_a: 1, team_h_difficulty: 4, team_a_difficulty: 3 },
  { event: 2, team_h: 2, team_a: 1, team_h_difficulty: 5, team_a_difficulty: 2 }, // team 1 double in GW2
];

test('outlook totals add up every match, including doubles and blanks', () => {
  const rows = outlookTable(model, fixtures, teams, 1, 2);
  const strong = rows.find((r) => r.team.id === 1);
  const expected = matchOutlook(model, 1, 2, true).goalsFor + matchOutlook(model, 1, 3, false).goalsFor + matchOutlook(model, 1, 2, false).goalsFor;
  assert.ok(Math.abs(strong.goals - expected) < 1e-9);
  const mid = rows.find((r) => r.team.id === 3);
  assert.equal(mid.run[0].matches.length, 0); // blank in GW1
});

test('best teams by period covers the rest of the season in blocks', () => {
  const periods = bestByPeriod(model, fixtures, teams, 1, 5, 2, 1);
  assert.deepEqual(periods.map((p) => [p.from, p.to]), [[1, 2], [3, 4], [5, 5]]);
  assert.equal(periods[0].attack[0].team.id, 1);
  assert.equal(periods[0].defence[0].team.id, 1);
});
