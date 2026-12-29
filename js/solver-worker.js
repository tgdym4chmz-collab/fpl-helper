// Runs the planner in the background (a "web worker"), using the free HiGHS solver.
import loadHighs from '../vendor/highs/highs.mjs';
import { buildModel, projectAll } from './model/xp.js';
import { makeGameplan } from './model/gameplan.js';

self.onmessage = async ({ data: m }) => {
  try {
    const highs = await loadHighs();
    const players = m.data.bootstrap.players;
    const byId = new Map(players.map((p) => [p.id, p]));
    const proj = projectAll(buildModel(m.data, m.W), players, m.gw, 38);
    const plan = makeGameplan(highs, {
      squad: m.squad.map((id) => byId.get(id)), bank: m.bank, ft: m.ft, sellPrices: new Map(m.sellPrices), players, proj,
      gw: m.gw, W: m.W, rules: { team_limit: m.data.bootstrap.rules.team_limit, maxFt: m.maxFt },
      chipDefs: m.data.bootstrap.chips, chipsUsed: m.chipsUsed, cover: m.cover,
      force: { ...m.force, chipNow: m.chip },
    }, { timeLimit: 15 });
    self.postMessage(plan ? { plan } : { plan: null, error: "There's no plan that fits those choices. Try removing one." });
  } catch (err) {
    self.postMessage({ plan: null, error: `The planner couldn't run (${err.message}).` });
  }
};
