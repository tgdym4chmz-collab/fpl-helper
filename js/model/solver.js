// The planner's "brain": works out the best set of transfers, lineups and captains
// for the next few gameweeks all at once, instead of one week at a time.
//
// It writes the whole problem down as a list of rules and hands it to HiGHS, a free
// open-source solver (vendor/highs), which finds the best answer that obeys them:
//   - 2 goalkeepers, 5 defenders, 5 midfielders, 3 forwards; at most 3 per club
//   - never spend more than you have (sales at your selling price)
//   - a legal starting XI and one captain every gameweek
//   - free transfers build up by 1 a week to a maximum of 5; extras cost 4 points
// Score = starters + captain again + a little for the bench − hits, with later
// gameweeks counting slightly less, plus a small value for transfers left at the end.
// Chips are fixed before solving: js/model/gameplan.js tries each option and compares.

import { shortlist } from './shortlist.js';

const NEED = { GKP: 2, DEF: 5, MID: 5, FWD: 3 };
const MIN = { GKP: 1, DEF: 3, MID: 2, FWD: 1 };
const MAX = { GKP: 1, DEF: 5, MID: 5, FWD: 3 };

const canBuy = (p) => p.can_select !== false && !p.removed && p.status !== 'u' && p.status !== 'n';
const playChance = (g) => (!g?.fixtures?.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));
const num = (x) => (Math.abs(x) < 1e-6 ? '0' : x.toFixed(5));

/** Adds up terms ("+ 1.2 x") over several lines, as very long lines aren't allowed. */
function sum(terms) {
  const out = [];
  let line = '';
  for (const [k, v] of terms) {
    if (Math.abs(k) < 1e-6) continue;
    line += ` ${k < 0 ? '-' : '+'} ${num(Math.abs(k))} ${v}`;
    if (line.length > 180) { out.push(line); line = ''; }
  }
  if (line) out.push(line);
  return out.join('\n');
}

/**
 * Writes the problem in "LP format".
 * @param {object} a
 *   squad, bank, ft, sellPrices, players, proj, gws, W, rules
 *   chips: { [gw]: 'freehit' | 'wildcard' | 'bboost' | '3xc' }
 *   maxHits: most hits allowed in one gameweek (default 1)
 */
export function buildProblem({ squad, bank, ft, sellPrices, players, proj, gws, W, rules, chips = {}, maxHits = W.maxHitsPerWeek ?? 1, force = {} }) {
  const maxFt = rules.maxFt ?? 5;
  const limit = rules.team_limit ?? 3;
  const xp = (p, g) => proj.get(p.id)?.gws[g]?.xp ?? 0;
  const disc = gws.map((_, i) => Math.pow(W.futureDiscount, i));
  const value = (p) => gws.reduce((a, g, i) => a + xp(p, g) * disc[i], 0);
  const owned = new Set(squad.map((p) => p.id));
  const pool = players.filter((p) => !owned.has(p.id) && canBuy(p) && value(p) > 0);
  const near = shortlist(pool, (p) => gws.slice(0, 2).reduce((a, g) => a + xp(p, g), 0), 1);
  const cands = [...new Set([...squad, ...shortlist(pool, value, W.solverDepth ?? 3), ...near, ...players.filter((p) => force.in?.includes(p.id))])];
  const byId = new Map(cands.map((p) => [p.id, p]));

  const obj = [];
  const cons = [];
  const bin = [];
  const add = (terms, op, rhs) => cons.push(`c${cons.length}:${sum(terms)}\n ${op} ${rhs}`);

  gws.forEach((g, t) => {
    const chip = chips[g];
    const S = (p) => `s${p.id}_${t}`;
    // Squad carries on from last week, plus buys, minus sales.
    for (const p of cands) {
      const terms = [[1, S(p)], [-1, `b${p.id}_${t}`], [1, `o${p.id}_${t}`]];
      if (t === 0) add(terms, '=', owned.has(p.id) ? 1 : 0);
      else add([...terms, [-1, `s${p.id}_${t - 1}`]], '=', 0);
      bin.push(S(p), `b${p.id}_${t}`, `o${p.id}_${t}`);
    }
    for (const pos of Object.keys(NEED)) add(cands.filter((p) => p.position === pos).map((p) => [1, S(p)]), '=', NEED[pos]);
    for (const team of new Set(cands.map((p) => p.team))) {
      const inTeam = cands.filter((p) => p.team === team);
      if (inTeam.length > limit) add(inTeam.map((p) => [1, S(p)]), '<=', limit);
    }
    // Money: what's left after this week must not be negative.
    const cash = [];
    for (let k = 0; k <= t; k++) for (const p of cands) {
      cash.push([-(owned.has(p.id) ? (sellPrices.get(p.id) ?? p.now_cost) : p.now_cost), `o${p.id}_${k}`], [p.now_cost, `b${p.id}_${k}`]);
    }
    add(cash, '<=', bank);

    // Transfers. f = free transfers held at the start of the week, h = hits.
    const moves = cands.map((p) => [1, `b${p.id}_${t}`]);
    if (chip === 'freehit') {
      add(moves, '=', 0);
      add([[1, `h${t}`]], '=', 0);
      add([[1, `f${t + 1}`], [-1, `f${t}`]], '<=', 0); // kept, but no extra one
    } else if (chip === 'wildcard') {
      // A small head start for the last plan's team, so it doesn't change over nothing.
      for (const p of cands) if (force.preferTeam?.includes(p.id)) obj.push([0.3, S(p)]);
      add([[1, `h${t}`]], '=', 0);
      add([[1, `f${t + 1}`], [-1, `f${t}`]], '<=', 0);
    } else {
      add([...moves, [-1, `f${t}`], [-1, `h${t}`]], '<=', 0);
      add([[1, `f${t + 1}`], [-1, `f${t}`], [-1, `h${t}`], ...moves], '<=', 1);
      add([[1, `h${t}`]], '<=', maxHits);
    }
    obj.push([-(W.hitCost + (W.hitMargin ?? 0)), `h${t}`]);

    if (chip === 'freehit') return; // that week's points come from the Free Hit team
    // Lineup and captain.
    const bench = chip === 'bboost' ? 1 : W.benchWeight;
    const capTimes = chip === '3xc' ? 2 : 1;
    for (const p of cands) {
      const x = xp(p, g);
      add([[1, `x${p.id}_${t}`], [-1, S(p)]], '<=', 0);
      add([[1, `c${p.id}_${t}`], [-1, `x${p.id}_${t}`]], '<=', 0);
      // If the captain doesn't play, the vice-captain counts double instead.
      const cap = x + (1 - playChance(proj.get(p.id)?.gws[g])) * Math.min(x, W.viceWorth);
      obj.push([disc[t] * x * (1 - bench), `x${p.id}_${t}`], [disc[t] * x * bench, S(p)], [disc[t] * cap * capTimes, `c${p.id}_${t}`]);
      bin.push(`x${p.id}_${t}`, `c${p.id}_${t}`);
    }
    add(cands.map((p) => [1, `x${p.id}_${t}`]), '=', 11);
    add(cands.map((p) => [1, `c${p.id}_${t}`]), '=', 1);
    for (const pos of Object.keys(MIN)) {
      const list = cands.filter((p) => p.position === pos).map((p) => [1, `x${p.id}_${t}`]);
      add(list, '>=', MIN[pos]);
      add(list, '<=', MAX[pos]);
    }
  });
  add([[1, 'f0']], '=', ft);
  // Your own wishes: players you want in, and players you won't sell.
  for (const id of force.in || []) if (byId.has(id)) { const t = gws.findIndex((g) => chips[g] !== 'freehit'); for (let k = t; k < gws.length; k++) add([[1, `s${id}_${k}`]], '=', 1); }
  for (const id of force.keep || []) if (owned.has(id)) for (let k = 0; k < gws.length; k++) add([[1, `s${id}_${k}`]], '=', 1);
  // A small cost per move stops pointless swaps between near-identical players:
  // projections aren't precise enough to tell them apart. Players in the previous plan
  // get a small head start, so the advice doesn't flip back and forth over nothing.
  gws.forEach((_, t) => { if (chips[gws[t]] !== 'wildcard') for (const p of cands) obj.push([-(W.moveFriction ?? 0) + (force.prefer?.includes(p.id) ? 0.3 : 0), `b${p.id}_${t}`]); });
  obj.push([W.savedTransferValue, `f${gws.length}`]);

  const free = gws.map((_, i) => ` 0 <= f${i + 1} <= ${maxFt}`).concat(gws.map((_, i) => ` 0 <= h${i} <= 15`));
  const lp = `Maximize\n obj:${sum(obj)}\nSubject To\n${cons.join('\n')}\nBounds\n${free.join('\n')}\nBinary\n${bin.join('\n')}\nEnd\n`;
  return { lp, cands: byId };
}

/** Solves the problem and turns the answer back into weekly steps. */
export function solvePlan(highs, args, { timeLimit = 20, gap = 0.002 } = {}) {
  const { gws, squad, bank, ft, sellPrices, W, chips = {} } = args;
  const { lp, cands } = buildProblem(args);
  const res = highs.solve(lp, { time_limit: timeLimit, mip_rel_gap: gap, output_flag: false });
  if (!res.Columns || !Object.keys(res.Columns).length || !Number.isFinite(res.ObjectiveValue)) return null;
  const on = (name) => (res.Columns[name]?.Primal ?? 0) > 0.5;
  const maxFt = args.rules.maxFt ?? 5;
  let money = bank; let free = ft; let cur = squad.slice();
  const owned = new Set(squad.map((p) => p.id));
  const steps = gws.map((gw, t) => {
    const ins = []; const outs = [];
    for (const [id, p] of cands) {
      const b = on(`b${id}_${t}`); const o = on(`o${id}_${t}`);
      if (b && !o) ins.push(p);
      if (o && !b) outs.push(p);
    }
    const chip = chips[gw] || null;
    const moves = pairMoves(outs, ins);
    for (const m of moves) money += (owned.has(m.out.id) ? sellPrices.get(m.out.id) ?? m.out.now_cost : m.out.now_cost) - m.in.now_cost;
    const gone = new Set(outs.map((p) => p.id));
    cur = cur.filter((p) => !gone.has(p.id)).concat(ins);
    const hits = chip === 'wildcard' ? 0 : Math.max(0, moves.length - free);
    const step = { gw, chip, ftBefore: free, moves, hits, hitCost: hits * W.hitCost, squad: cur, bank: money };
    free = chip === 'wildcard' || chip === 'freehit' ? free : Math.min(maxFt, Math.max(0, free - moves.length) + 1);
    return step;
  });
  return { status: res.Status, objective: res.ObjectiveValue, steps, ftAfter: free };
}

/** Matches each sale with a buy in the same position, dearest first. */
export function pairMoves(outs, ins) {
  const moves = [];
  for (const pos of Object.keys(NEED)) {
    const o = outs.filter((p) => p.position === pos).sort((a, b) => b.now_cost - a.now_cost);
    const i = ins.filter((p) => p.position === pos).sort((a, b) => b.now_cost - a.now_cost);
    o.forEach((p, k) => { if (i[k]) moves.push({ out: p, in: i[k] }); });
  }
  return moves.sort((a, b) => b.in.now_cost - a.in.now_cost);
}
