// The one place every recommendation comes from: transfers, chips, lineup and
// captain for the next few gameweeks, decided together so they can't contradict
// each other. The Home page, Planner and deadline reminder all show this plan.
//
//   1. Work out which chips have to be used soon, and which are worth holding.
//   2. For each sensible chip timing, solve the whole run of gameweeks
//      (js/model/solver.js) and add up the points.
//   3. Keep the best plan, and remember the others for comparison.

import { chipStatus, seasonChipPlan, CHIP_LABELS } from './chips.js';
import { pickLineup, pickCaptains, subsValue, teamValue } from './lineup.js';
import { solvePlan } from './solver.js';
import { rivalSquad } from './rivals.js';

const playChance = (g) => (!g?.fixtures?.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));

const asItem = (p, proj, gw) => {
  const g = proj.get(p.id)?.gws[gw];
  return { id: p.id, position: p.position, xp: g?.xp ?? 0, pPlay: playChance(g) };
};

/** Points expected from a line-up as given (lists of player objects), with automatic subs and the vice-captain counted. */
export function lineupPoints(starters, bench, captainId, viceId, proj, gw) {
  const st = starters.map((p) => asItem(p, proj, gw));
  const by = (id) => st.find((p) => p.id === id);
  return teamValue(st, bench.map((p) => asItem(p, proj, gw)), by(captainId) ?? { xp: 0, pPlay: 1 }, by(viceId));
}

/**
 * Best XI, bench order and captain for a squad in one gameweek.
 * @returns xp: points expected, counting automatic subs and the vice-captain stepping in.
 *          core: starters plus captain only, which is what the solver adds up. benchXp: the bench's own points.
 */
export function lineupFor(squad, proj, gw, W, chip = null) {
  const lu = pickLineup(squad.map((p) => asItem(p, proj, gw)));
  const { captain, vice } = pickCaptains(lu.starters);
  const bench = lu.bench.reduce((a, p) => a + p.xp, 0);
  const armband = captain.xp + (1 - captain.pPlay) * vice.xp;
  const extra = (chip === '3xc' ? armband : 0);
  const xp = lu.total + armband + extra + (chip === 'bboost' ? bench : subsValue(lu.starters, lu.bench));
  return { formation: lu.formation, starters: lu.starters.map((p) => p.id), bench: lu.bench.map((p) => p.id), captain: captain.id, vice: vice.id, xp, core: lu.total + captain.xp, benchXp: bench };
}

/** The best 15 for a single gameweek with everything you could spend (Free Hit). */
export function freeHitSquad(highs, args, gw, opts) {
  const r = solvePlan(highs, { ...args, gws: [gw], chips: { [gw]: 'wildcard' }, force: { preferTeam: args.force.preferTeam }, W: { ...args.W, benchWeight: 0.15, moveFriction: 0 } }, opts);
  return r?.steps[0].squad ?? null;
}

/**
 * @param {object} highs  the loaded solver
 * @param {object} a  { squad, bank, ft, sellPrices, players, proj, gw, W, rules, chipDefs, chipsUsed, force }
 *   force: { in: [ids you want], keep: [ids not to sell], avoid: [ids not to buy], chips: { gw: name },
 *            chipNow: a chip you've already played this week,
 *            chipAt: { 'freehit-20': 24 or 'hold' } (chip name and window start → your choice),
 *            prevChips, preferTeam: the last plan's chip timing and one-week team,
 *            prefer: [ids in the last plan, given a small head start] }
 *   cover: { id, owners, of } the player most of your rivals own, or null
 */
export function makeGameplan(highs, a, opts = {}) {
  const { squad, bank, ft, sellPrices, players, proj, gw, W, rules, chipDefs, chipsUsed, force = {} } = a;
  const last = Math.min(gw + W.decisionHorizon - 1, 38);
  const gws = [];
  for (let g = gw; g <= last; g++) gws.push(g);
  const usable = players.filter((p) => !force.avoid?.includes(p.id) || squad.some((q) => q.id === p.id));
  const args = { squad, bank, ft, sellPrices, players: usable, proj, gws, W, rules, force };

  // Chips: long-term ones are held or placed by the season chip plan.
  const status = chipStatus(chipDefs, chipsUsed, gw);
  const left = status.filter((c) => c.state === 'available' || c.state === 'upcoming');
  const season = seasonChipPlan({ left, squad, bank, sellPrices, players: usable, proj, from: gw, W, rules });
  const base = {};
  const mine = (c) => force.chipAt?.[`${c.name}-${c.start_event}`]; // your own choice for this chip
  for (const c of left) { const g = mine(c); if (typeof g === 'number' && gws.includes(g)) base[g] = c.name; }
  for (const p of season.plan) if (!mine(p.chip) && p.gw && gws.includes(p.gw) && !base[p.gw]) base[p.gw] = p.chip.name;

  // Chips that run out within the plan must be used, so try every week for them.
  const expiring = left.filter((c) => c.state === 'available' && c.stop_event <= last && !mine(c));
  const legal = (chips) => {
    const fh = Object.entries(chips).filter(([, c]) => c === 'freehit').map(([g]) => Number(g));
    return !fh.some((g) => fh.includes(g + 1));
  };
  const options = [];
  const tried = new Set();
  const consider = (chips) => {
    // A chip you've already played for this gameweek is fixed.
    if (force.chipNow && chips[gw] !== force.chipNow) return;
    const key = JSON.stringify(Object.entries(chips).sort());
    if (!tried.has(key) && legal(chips)) { tried.add(key); options.push({ chips }); }
  };
  if (force.chips) consider(force.chips);
  else {
    consider(base);
    for (const c of expiring) {
      const without = Object.fromEntries(Object.entries(base).filter(([g, n]) => !(n === c.name && Number(g) <= c.stop_event)));
      for (const g of gws.filter((x) => x >= c.start_event && x <= c.stop_event)) if (!without[g]) consider({ ...without, [g]: c.name });
    }
  }

  if (!options.length && force.chipNow) options.push({ chips: { ...base, [gw]: force.chipNow } });

  const fhCache = new Map();
  const fhFor = (g) => { if (!fhCache.has(g)) fhCache.set(g, freeHitSquad(highs, args, g, opts)); return fhCache.get(g); };
  const evaluate = (o, extra = {}) => {
    const r = solvePlan(highs, { ...args, ...extra, chips: o.chips }, opts);
    if (!r) return null;
    const weeks = r.steps.map((s) => {
      const team = s.chip === 'freehit' ? fhFor(s.gw) || s.squad : s.squad;
      return { ...s, team, lineup: lineupFor(team, proj, s.gw, W, s.chip) };
    });
    let score = r.objective;
    weeks.forEach((w, i) => { if (w.chip === 'freehit') score += W.futureDiscount ** i * (w.lineup.core + W.benchWeight * w.lineup.benchXp); });
    const points = weeks.reduce((t, w) => t + w.lineup.xp - w.hitCost, 0);
    return { ...o, weeks, score, points };
  };
  // Level options: stay with the last plan's chip timing.
  const same = (o) => force.prevChips && JSON.stringify(Object.entries(o.chips).sort()) === JSON.stringify(Object.entries(force.prevChips).sort());
  const rank = (o) => o.score + (same(o) ? W.planLoyalty ?? 0 : 0);
  let solved = options.slice(0, 8).map((o) => evaluate(o)).filter(Boolean).sort((x, y) => rank(y) - rank(x));
  if (!solved.length) return null;
  let best = solved[0];

  // The player most of your rivals own: if a plan with him is as good as level, use it.
  let cover = null;
  const star = a.cover;
  if (star && !force.avoid?.includes(star.id) && !squad.some((p) => p.id === star.id)) {
    const has = (o) => o.weeks.some((w) => w.moves.some((m) => m.in.id === star.id));
    if (!has(best)) {
      const with_ = solved.slice(0, 2)
        .map((o) => evaluate({ chips: o.chips, cover: true }, { force: { ...force, in: [...(force.in || []), star.id] } }))
        .filter(Boolean).sort((x, y) => rank(y) - rank(x))[0];
      if (with_) {
        cover = { ...star, cost: Math.max(0, best.score - with_.score), used: rank(best) - rank(with_) <= W.coverMargin + (force.prevCover ? 1 : 0) };
        solved = [...solved, with_];
        if (cover.used) best = with_;
      }
    } else cover = { ...star, cost: 0, used: true };
  }

  // What you'd score by just leaving your team alone (best lineup each week).
  const hold = gws.reduce((t, g) => t + lineupFor(squad, proj, g, W).xp, 0);
  const chipText = (chips) => Object.entries(chips).map(([g, n]) => `${CHIP_LABELS[n] || n} in GW${g}`).join(', ') || 'No chip';

  return {
    gw, gws, ft, bank,
    points: best.points,
    doNothing: hold,
    options: solved.map((o) => ({ chips: o.chips, label: chipText(o.chips), cover: !!o.cover, points: o.points, chosen: o === best })),
    cover,
    weeks: best.weeks.map((w) => ({
      gw: w.gw, chip: w.chip, ftBefore: w.ftBefore, hits: w.hits, hitCost: w.hitCost, bank: w.bank,
      moves: w.moves.map((m) => ({ out: m.out.id, in: m.in.id, price: m.in.now_cost })),
      squad: w.squad.map((p) => p.id), ...w.lineup,
    })),
    chips: season.plan.map((p) => {
      const g = Object.entries(best.chips).find(([k, n]) => n === p.chip.name && Number(k) >= p.chip.start_event && Number(k) <= p.chip.stop_event)?.[0];
      return { key: `${p.chip.name}-${p.chip.start_event}`, choice: mine(p.chip) ?? null, name: p.chip.name, label: p.chip.label, start: p.chip.start_event, stop: p.chip.stop_event, gw: g ? Number(g) : gws.includes(p.gw) ? null : p.gw, hold: !g && p.hold };
    }),
  };
}

// Raise this when the way plans are worked out changes, so old saved plans aren't reused.
const ENGINE = 6;

/**
 * A fingerprint of everything the plan depends on, so the browser knows whether the
 * plan saved with the data fits your squad or it needs to work out a new one.
 */
export function planKey({ gw, squad, bank, ft, sellPrices, updatedAt, W, news = {}, force = {} }) {
  const ids = squad.map((p) => p.id).sort((a, b) => a - b);
  let h = 0; // short code for the settings, so changing config/weights.js triggers a new plan
  for (const c of JSON.stringify(W || {})) h = (h * 31 + c.charCodeAt(0)) | 0;
  return JSON.stringify([ENGINE, updatedAt, h, gw, ids, ids.map((id) => sellPrices.get(id)), bank, ft, news,
    force.in || [], force.keep || [], force.avoid || [], force.chipAt || {}]);
}

/** The player you don't own that most of your mini-league rivals do (or null). */
export function starToCover(rivals, squad, W) {
  const managers = Object.values(rivals?.managers || {}).filter((m) => m.picks?.length);
  if (managers.length < 3) return null;
  const mine = new Set(squad.map((p) => p.id));
  const count = new Map();
  for (const m of managers) for (const p of rivalSquad(m)) if (!mine.has(p.element)) count.set(p.element, (count.get(p.element) || 0) + 1 + (p.is_captain ? 0.5 : 0));
  const top = [...count].sort((a, b) => b[1] - a[1])[0];
  if (!top) return null;
  const owners = managers.filter((m) => rivalSquad(m).some((p) => p.element === top[0])).length;
  const captains = managers.filter((m) => m.picks.some((p) => p.element === top[0] && p.is_captain)).length;
  return owners / managers.length >= W.coverOwnership ? { id: top[0], owners, captains, of: managers.length } : null;
}

/** What to carry over from the last plan for the same gameweek, so advice stays steady. */
export function carryOver(old, gw) {
  if (old?.gw !== gw) return {};
  const fh = old.weeks.find((w) => w.chip === 'freehit');
  return {
    prefer: old.weeks.flatMap((w) => w.moves.map((m) => m.in)),
    preferTeam: fh ? [...fh.starters, ...fh.bench] : [],
    prevChips: Object.fromEntries(old.weeks.filter((w) => w.chip).map((w) => [w.gw, w.chip])),
    prevCover: !!old.cover?.used,
  };
}
