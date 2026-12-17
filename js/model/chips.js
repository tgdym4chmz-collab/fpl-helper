import { pickLineup, pickCaptains } from './lineup.js';
import { squadScore } from './transfers.js';
import { bestSquad } from './optimise.js';

// Chip rules. The chip list (names and which gameweeks each copy can be played in)
// comes from the FPL game data, so it follows this season's rules automatically.

export const CHIP_LABELS = {
  wildcard: 'Wildcard',
  freehit: 'Free Hit',
  bboost: 'Bench Boost',
  '3xc': 'Triple Captain',
  manager: 'Assistant Manager',
};

/**
 * Works out which chips are used, still available, or expired.
 * @param {Array} chips      bootstrap.chips: [{ id, name, start_event, stop_event }]
 * @param {Array} chipsUsed  team.chips_used: [{ name, event }]
 * @param {number} nextGw    the next gameweek you can still make changes for
 * @returns {Array} [{ id, name, label, start_event, stop_event, state: 'used'|'available'|'expired'|'upcoming', usedIn }]
 */
export function chipStatus(chips, chipsUsed, nextGw) {
  const unmatched = [...(chipsUsed || [])];
  return chips
    .slice()
    .sort((a, b) => a.start_event - b.start_event || a.id - b.id)
    .map((c) => {
      const i = unmatched.findIndex((u) => u.name === c.name && u.event >= c.start_event && u.event <= c.stop_event);
      let state;
      let usedIn = null;
      if (i >= 0) {
        state = 'used';
        usedIn = unmatched[i].event;
        unmatched.splice(i, 1);
      } else if (nextGw > c.stop_event) state = 'expired';
      else if (nextGw < c.start_event) state = 'upcoming';
      else state = 'available';
      return { id: c.id, name: c.name, label: CHIP_LABELS[c.name] || c.name, start_event: c.start_event, stop_event: c.stop_event, state, usedIn };
    });
}

// ---------------------------------------------------------------------------
//  Chip values and planning
// ---------------------------------------------------------------------------

const gwPlay = (g) => (!g || !g.fixtures.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));

function lineupFor(squad, proj, gw) {
  const items = squad.map((p) => {
    const g = proj.get(p.id)?.gws[gw];
    return { id: p.id, position: p.position, xp: g?.xp ?? 0, pPlay: gwPlay(g) };
  });
  return pickLineup(items);
}

const canBuy = (p) => p.can_select && !p.removed && p.status !== 'u' && p.status !== 'n';

/**
 * Points each chip would add in each gameweek, with your current squad.
 *  - Bench Boost:   your bench's expected points (they all count).
 *  - Triple Captain: your captain's expected points again (3× instead of 2×).
 *  - Free Hit:      best one-week squad within your budget, minus your squad, for that week.
 *  - Wildcard:      best squad for the 6 weeks from that gameweek, minus your squad, over those weeks.
 * @returns { [gw]: { bboost, '3xc', freehit, wildcard } } each { value, detail }
 */
export function chipValues({ squad, bank, sellPrices, players, proj, gws, W, rules, want }) {
  const budget = bank + squad.reduce((a, p) => a + (sellPrices.get(p.id) ?? p.now_cost), 0);
  const pool = players.filter(canBuy).concat(squad.filter((p) => !canBuy(p)));
  const opts = { teamLimit: rules.team_limit ?? 3, benchWeight: W.benchWeight };
  const out = {};
  for (const gw of gws) {
    const lu = lineupFor(squad, proj, gw);
    const cap = pickCaptains(lu.starters, W.captainRiskAversion).captain;
    const row = {};
    if (want.bboost) {
      row.bboost = { value: lu.bench.reduce((a, p) => a + p.xp, 0), detail: { bench: lu.bench } };
    }
    if (want['3xc']) row['3xc'] = { value: cap.xp, detail: { captain: cap } };
    if (want.freehit) {
      const xpIn = (p) => proj.get(p.id)?.gws[gw]?.xp ?? 0;
      const fh = bestSquad(pool, xpIn, budget, opts);
      const fhPlayers = fh ? [...fh.xi, ...fh.bench] : squad;
      const value = squadScore(fhPlayers, proj, gw, W) - squadScore(squad, proj, gw, W);
      row.freehit = { value: Math.max(0, value), detail: { team: fh, budget } };
    }
    if (want.wildcard) {
      const span = gws.filter((g) => g >= gw).slice(0, 6);
      if (span.length === 6) {
        const disc = span.map((_, i) => Math.pow(W.futureDiscount, i));
        const sumXp = (p) => span.reduce((a, g, i) => a + (proj.get(p.id)?.gws[g]?.xp ?? 0) * disc[i], 0);
        const wc = bestSquad(pool, sumXp, budget, opts);
        const wcPlayers = wc ? [...wc.xi, ...wc.bench] : squad;
        const value = span.reduce((a, g, i) => a + disc[i] * (squadScore(wcPlayers, proj, g, W) - squadScore(squad, proj, g, W)), 0);
        row.wildcard = { value: Math.max(0, value), detail: { team: wc, span } };
      }
    }
    out[gw] = row;
  }
  return out;
}

/**
 * Chooses the best gameweek for each chip you still have, within these rules:
 *  - each chip only inside its own window (e.g. GW1–19 or GW20–38)
 *  - only one chip per gameweek
 *  - two Free Hits can't be played in back-to-back gameweeks (e.g. GW19 then GW20)
 * A chip whose window goes past the gameweeks we can see may be "held" instead,
 * if no gameweek in view beats its hold threshold (a typical double or blank
 * gameweek value later on). A chip that expires within view is always used,
 * because an unused chip is worth nothing.
 *
 * @param {Array} chips   chipStatus() entries with state 'available' or 'upcoming'
 * @param {object} values chipValues() result
 * @param {number[]} gws  gameweeks in view
 * @param {object} holdValue  { chipName: points }
 * @param {number} holdAfter  a chip whose window runs past this gameweek may be held
 *                            (default: the last gameweek in view)
 * @returns {{ plan: Array<{ chip, gw|null, value, hold }>, total }}
 */
export function planChips(chips, values, gws, holdValue, holdAfter = gws[gws.length - 1]) {
  const choices = chips.map((c) => {
    const opts = gws
      .filter((gw) => gw >= c.start_event && gw <= c.stop_event && values[gw]?.[c.name])
      .map((gw) => ({ gw, value: values[gw][c.name].value }));
    if (c.stop_event > holdAfter) opts.push({ gw: null, value: holdValue[c.name] ?? 0, hold: true });
    if (!opts.length) opts.push({ gw: null, value: 0, hold: false }); // nothing possible in view
    return opts;
  });

  let best = { total: -Infinity, pick: [] };
  const used = new Set();
  const fhWeeks = [];
  const pick = [];
  const dfs = (i, total) => {
    if (i === chips.length) {
      if (total > best.total + 1e-9) best = { total, pick: pick.slice() };
      return;
    }
    for (const o of choices[i]) {
      if (o.gw != null) {
        if (used.has(o.gw)) continue;
        if (chips[i].name === 'freehit' && fhWeeks.some((w) => Math.abs(w - o.gw) === 1)) continue;
      }
      if (o.gw != null) { used.add(o.gw); if (chips[i].name === 'freehit') fhWeeks.push(o.gw); }
      pick.push(o);
      dfs(i + 1, total + o.value);
      pick.pop();
      if (o.gw != null) { used.delete(o.gw); if (chips[i].name === 'freehit') fhWeeks.pop(); }
    }
  };
  dfs(0, 0);
  return {
    total: best.total,
    plan: chips.map((c, i) => ({ chip: c, gw: best.pick[i]?.gw ?? null, value: best.pick[i]?.value ?? 0, hold: !!best.pick[i]?.hold })),
  };
}

/**
 * What holding each chip for later is worth: the larger of a fixed minimum and
 * your typical value for that chip in a normal week × the double-gameweek
 * multiplier (a chip played in a double gameweek usually scores much more).
 */
export function holdValues(values, gws, W) {
  const out = {};
  for (const name of Object.keys(W.chipHoldValue)) {
    const vals = gws.map((gw) => values[gw]?.[name]?.value).filter((v) => v != null);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    out[name] = Math.max(W.chipHoldValue[name], avg * W.chipDoubleMultiplier);
  }
  return out;
}

/**
 * The whole season's chip plan, used by the Chips tab and the reminder so they
 * always agree. Values are worked out for every gameweek left (projections must
 * cover `from` to GW38). Gameweeks within `W.chipPlannerGws` are trusted; a chip
 * whose window runs past them can be held for a double or blank gameweek that
 * hasn't been announced yet. A double gameweek that HAS been announced, however
 * far ahead, shows up in the values and is targeted automatically.
 */
export function seasonChipPlan({ left, squad, bank, sellPrices, players, proj, from, W, rules, last = 38 }) {
  const gws = [];
  for (let g = from; g <= last; g++) gws.push(g);
  const holdAfter = Math.min(from + W.chipPlannerGws - 1, last);
  if (!left.length) return { gws, holdAfter, values: {}, hold: {}, plan: [] };
  const values = chipValues({
    squad, bank, sellPrices, players, proj, gws, W, rules,
    want: Object.fromEntries(left.map((c) => [c.name, true])),
  });
  const hold = holdValues(values, gws, W);
  const { plan } = planChips(left, values, gws, hold, holdAfter);
  return { gws, holdAfter, values, hold, plan };
}
