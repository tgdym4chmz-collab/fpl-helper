// Runs the planner in the background (a "web worker"), using the free HiGHS solver.
import loadHighs from '../vendor/highs/highs.mjs';
import { buildModel, projectAll } from './model/xp.js';
import { makeGameplan } from './model/gameplan.js';
import { checkTeam, averageWeek } from './model/teamcheck.js';

let highs = null;

self.onmessage = async ({ data: m }) => {
  try {
    highs ??= await loadHighs();
    const players = m.data.bootstrap.players;
    const byId = new Map(players.map((p) => [p.id, p]));
    const rules = { team_limit: m.data.bootstrap.rules.team_limit, maxFt: m.maxFt };
    const common = { bank: m.bank, sellPrices: new Map(m.sellPrices), players, gw: m.gw, W: m.W, rules };
    const model = buildModel(m.data, m.W);
    const opts = { timeLimit: 15 };
    if (m.check) { // "Check a team"
      let proj = projectAll(model, players, m.gw, m.check.to);
      if (m.check.to > m.gw) proj = averageWeek(proj, Array.from({ length: m.check.to - m.gw + 1 }, (_, i) => m.gw + i));
      self.postMessage({ check: checkTeam(highs, { ...common, proj, squad: m.check.ids.map((id) => byId.get(id)), mine: m.squad.map((id) => byId.get(id)) }, opts) });
      return;
    }
    const plan = makeGameplan(highs, {
      ...common, squad: m.squad.map((id) => byId.get(id)), ft: m.ft, proj: projectAll(model, players, m.gw, 38),
      chipDefs: m.data.bootstrap.chips, chipsUsed: m.chipsUsed, cover: m.cover, force: { ...m.force, chipNow: m.chip },
    }, opts);
    self.postMessage(plan ? { plan } : { plan: null, error: "There's no plan that fits those choices. Try removing one." });
  } catch (err) {
    self.postMessage({ plan: null, error: `The planner couldn't run (${err.message}).` });
  }
};
