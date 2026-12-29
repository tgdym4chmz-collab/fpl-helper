// ============================================================================
//  Expected points (xP) model
// ============================================================================
//  For each player and each upcoming fixture this works out, in plain steps:
//    1. Will he play?      chance of being available × chance of starting
//    2. How long for?      expected minutes, and the chance of playing 60+
//    3. What will he do?   goals, assists, clean sheet, saves, defensive
//                          contributions, bonus and cards, from his per-90 rates
//    4. Against whom?      adjusted for the opponent's strength and home or away
//  Points per action come from this season's FPL scoring rules. All other
//  adjustable numbers are in config/weights.js.
// ============================================================================

import { seasonLabel } from './season.js';

const POS_KEYS = ['GKP', 'DEF', 'MID', 'FWD'];

// Typical per-90 numbers for regular players (from 2026/27). Only used at the very
// start of a season when there's no end-of-season snapshot to use instead.
const DEFAULT_PRIOR = {
  GKP: { xg: 0, xa: 0.002, dc: 0, saves: 2.95, bonus: 0.3, yc: 0.04, rc: 0 },
  DEF: { xg: 0.064, xa: 0.057, dc: 7.9, saves: 0, bonus: 0.19, yc: 0.19, rc: 0.009 },
  MID: { xg: 0.163, xa: 0.131, dc: 8.5, saves: 0, bonus: 0.33, yc: 0.21, rc: 0.008 },
  FWD: { xg: 0.458, xa: 0.054, dc: 4.2, saves: 0, bonus: 0.7, yc: 0.17, rc: 0.008 },
};

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Chance that a Poisson-distributed count with average `mean` is at least `k`.
export function poissonAtLeast(mean, k) {
  if (k <= 0) return 1;
  let term = Math.exp(-mean);
  let cdf = term;
  for (let i = 1; i < k; i++) {
    term *= mean / i;
    cdf += term;
  }
  return clamp(1 - cdf, 0, 1);
}

// Average of floor(G / 2) when G is Poisson(mean): the expected number of
// "−1 for every 2 goals conceded" deductions.
export function expectedConcededDeductions(mean) {
  let total = 0;
  let p = Math.exp(-mean);
  for (let g = 0; g <= 15; g++) {
    if (g > 0) p *= mean / g;
    total += Math.floor(g / 2) * p;
  }
  return total;
}

// Moves a rate towards a "prior" (typical) value when based on few minutes.
const shrink = (total, minutes, priorPer90, priorMinutes) =>
  ((total + (priorPer90 * priorMinutes) / 90) / (minutes + priorMinutes)) * 90;

/**
 * Builds everything the model needs that is shared between players:
 * team strengths, positional averages and recent minutes.
 */
export function buildModel({ bootstrap, fixtures, recent, lastSeason = null }, W) {
  const teams = bootstrap.teams.map((t) => t.id);
  // Last season's snapshot, if we have one (and it really is from an earlier season).
  const last = lastSeason && lastSeason.season !== seasonLabel(bootstrap.events) ? lastSeason : null;
  const finished = fixtures.filter((f) => f.finished && f.team_h_score != null);

  // ---- Team strength: goals for and against per match, real and expected.
  const stat = new Map(teams.map((id) => [id, { played: 0, gf: 0, ga: 0, xgf: 0, xga: 0 }]));
  for (const f of finished) {
    const h = stat.get(f.team_h);
    const a = stat.get(f.team_a);
    h.played++; a.played++;
    h.gf += f.team_h_score; h.ga += f.team_a_score;
    a.gf += f.team_a_score; a.ga += f.team_h_score;
  }
  for (const p of bootstrap.players) {
    const s = stat.get(p.team);
    if (!s) continue;
    s.xgf += p.expected_goals || 0;
    if (p.position === 'GKP') s.xga += p.expected_goals_conceded || 0; // keepers cover (almost) every minute
  }
  const totalPlayed = [...stat.values()].reduce((a, s) => a + s.played, 0) || 1;
  const mix = (goals, xg) => W.actualGoalsWeight * goals + (1 - W.actualGoalsWeight) * xg;
  const goalsSum = [...stat.values()].reduce((a, s) => a + mix(s.gf, s.xgf), 0);
  const leagueAvg = last
    ? (goalsSum + last.leagueAvg * 60) / (totalPlayed + 60) // last season counts as 3 gameweeks of matches
    : goalsSum / totalPlayed || 1.4;

  const strength = new Map();
  const codeOf = new Map(bootstrap.teams.map((t) => [t.id, t.code]));
  for (const [id, s] of stat) {
    // Small samples are pulled towards a starting guess: average (1.0), or with a
    // snapshot, last season's strength (promoted clubs get a weaker default).
    let k = W.teamShrinkMatches;
    let base = { attack: 1, defence: 1 };
    if (last) {
      k = W.lastSeasonTeamMatches;
      base = last.teams[codeOf.get(id)] || W.promotedTeamStrength;
    }
    const attack = (mix(s.gf, s.xgf) + leagueAvg * k * base.attack) / (s.played + k) / leagueAvg;
    const defence = (mix(s.ga, s.xga) + leagueAvg * k * base.defence) / (s.played + k) / leagueAvg; // >1 = leaky
    strength.set(id, { attack, defence, played: s.played });
  }

  // ---- Positional averages (per 90) among regular players, used to steady small samples.
  const prior = {};
  for (const pos of POS_KEYS) {
    const regs = bootstrap.players.filter((p) => p.position === pos && p.minutes >= 450);
    if (regs.length < 10) { prior[pos] = last?.prior?.[pos] || DEFAULT_PRIOR[pos]; continue; } // too early in the season
    const mins = regs.reduce((a, p) => a + p.minutes, 0) || 1;
    const per90 = (field) => (regs.reduce((a, p) => a + (p[field] || 0), 0) / mins) * 90;
    prior[pos] = {
      xg: per90('expected_goals'), xa: per90('expected_assists'), dc: per90('defensive_contribution'),
      saves: per90('saves'), bonus: per90('bonus'), yc: per90('yellow_cards'), rc: per90('red_cards'),
    };
  }

  // ---- What players at a given price usually produce (per 90). FPL's prices are a good
  // summary of how good a player is, so a £15m forward is steadied towards what £15m
  // forwards do, not towards the average forward.
  const priceFit = {};
  if (W.pricePrior) {
    for (const pos of POS_KEYS) {
      const regs = bootstrap.players.filter((p) => p.position === pos && p.minutes >= 450 && p.now_cost);
      if (regs.length >= 10) priceFit[pos] = fitByPrice(regs);
    }
  }

  // ---- Matches each team played in the recent window (for "how often does he start lately?").
  const recentGws = new Set(recent.gameweeks);
  const recentMatches = new Map(teams.map((id) => [id, 0]));
  for (const f of fixtures) {
    if (!recentGws.has(f.event) || !f.started) continue;
    recentMatches.set(f.team_h, recentMatches.get(f.team_h) + 1);
    recentMatches.set(f.team_a, recentMatches.get(f.team_a) + 1);
  }
  // Each club's matches in that window in order, and the days' rest before its next one.
  const teamMatches = new Map(teams.map((id) => [id, { done: [], count: new Map(), rest: null }]));
  const order = [...fixtures].filter((f) => f.event != null).sort((a, b) => a.event - b.event || String(a.kickoff_time).localeCompare(String(b.kickoff_time)));
  const lastKick = new Map();
  for (const f of order) for (const id of [f.team_h, f.team_a]) {
    const t = teamMatches.get(id);
    if (!t) continue;
    if (f.started) {
      if (recentGws.has(f.event)) { t.done.push(f.event); t.count.set(f.event, (t.count.get(f.event) || 0) + 1); }
      lastKick.set(id, f.kickoff_time);
    } else if (t.rest == null && f.kickoff_time && lastKick.get(id)) t.rest = (new Date(f.kickoff_time) - new Date(lastKick.get(id))) / 864e5;
  }
  const fieldIndex = Object.fromEntries(recent.fields.map((f, i) => [f, i]));

  const deadlines = new Map(bootstrap.events.map((e) => [e.id, e.deadline_time]));
  return { W, scoring: bootstrap.scoring, fixtures, strength, leagueAvg, prior, priceFit, recent, recentMatches, teamMatches, totalPlayers: bootstrap.total_players, fieldIndex, deadlines, last };
}

const PRICE_STATS = { xg: 'expected_goals', xa: 'expected_assists', bonus: 'bonus', saves: 'saves', dc: 'defensive_contribution' };

/** A straight line of per-90 output against price for each stat, weighted by minutes. */
export function fitByPrice(players) {
  const w = players.reduce((a, p) => a + p.minutes, 0);
  const mx = players.reduce((a, p) => a + p.minutes * p.now_cost, 0) / w;
  const sxx = players.reduce((a, p) => a + p.minutes * (p.now_cost - mx) ** 2, 0);
  const out = { lo: Math.min(...players.map((p) => p.now_cost)), hi: Math.max(...players.map((p) => p.now_cost)) };
  for (const [key, field] of Object.entries(PRICE_STATS)) {
    const rate = (p) => ((p[field] || 0) / p.minutes) * 90;
    const my = players.reduce((a, p) => a + p.minutes * rate(p), 0) / w;
    const sxy = players.reduce((a, p) => a + p.minutes * (p.now_cost - mx) * (rate(p) - my), 0);
    out[key] = { mean: my, slope: sxx ? sxy / sxx : 0, mx };
  }
  return out;
}

/** The starting guess for a player's rates: the average for his position, moved towards his price. */
export function priorFor(model, p) {
  const pr = model.prior[p.position];
  const fit = model.priceFit?.[p.position];
  if (!fit || !p.now_cost) return pr;
  const cost = clamp(p.now_cost, fit.lo, fit.hi);
  const out = { ...pr };
  for (const key of Object.keys(PRICE_STATS)) {
    const guess = Math.max(0, fit[key].mean + fit[key].slope * (cost - fit[key].mx));
    out[key] = pr[key] + model.W.pricePrior * (guess - pr[key]);
  }
  return out;
}

/** The player's per-90 rates, blending season and recent form, steadied for small samples. */
export function playerRates(model, p) {
  const { W, recent, fieldIndex: F } = model;
  let pr = priorFor(model, p);
  let priorMinutes = W.shrinkMinutes;
  // With last season's numbers for him, start from those instead of a typical player's.
  const ls = model.last?.players?.[p.code];
  if (ls && ls.pos === p.position && ls.minutes > 0) {
    const fromLast = (total, posRate) => shrink(total, ls.minutes, posRate, W.shrinkMinutes);
    pr = {
      xg: fromLast(ls.xg, pr.xg), xa: fromLast(ls.xa, pr.xa), dc: fromLast(ls.dc, pr.dc),
      saves: fromLast(ls.saves, pr.saves), bonus: fromLast(ls.bonus, pr.bonus),
      yc: fromLast(ls.yc, pr.yc), rc: fromLast(ls.rc, pr.rc),
    };
    priorMinutes = W.shrinkMinutes + Math.min(ls.minutes, W.lastSeasonMaxMinutes) * W.lastSeasonWeight;
  }
  const rows = recent.players[p.id] || [];
  const sum = (field) => rows.reduce((a, r) => a + (r[F[field]] || 0), 0);
  const rMin = sum('minutes');

  const blend = (seasonTotal, recentTotal, priorRate) => {
    const season = shrink(seasonTotal, p.minutes || 0, priorRate, priorMinutes);
    if (recentTotal == null) return season;
    const rec = shrink(recentTotal, rMin, season, W.shrinkMinutes); // recent is steadied towards his season rate
    return W.recentFormWeight * rec + (1 - W.recentFormWeight) * season;
  };
  // Real goals count a little alongside xG: a few players finish better than average.
  const gw = p.goals_scored == null ? 0 : (W.finishingWeight ?? 0);
  const goalsish = (1 - gw) * (p.expected_goals || 0) + gw * (p.goals_scored || 0);
  return {
    xg: blend(goalsish, sum('xg'), pr.xg),
    xa: blend(p.expected_assists || 0, sum('xa'), pr.xa),
    dc: blend(p.defensive_contribution || 0, sum('dc'), pr.dc),
    bonus: blend(p.bonus || 0, sum('bonus'), pr.bonus),
    saves: blend(p.saves || 0, null, pr.saves),
    yc: blend(p.yellow_cards || 0, null, pr.yc),
    rc: blend(p.red_cards || 0, null, pr.rc),
  };
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/**
 * Reads a return date from injury or suspension news, e.g. "Calf injury - Expected
 * back 26 Dec" or "Suspended until 03 Jan". Returns a Date, or null if there isn't one.
 */
export function returnDateFromNews(news, newsAdded) {
  const m = /(?:expected back|until)\s+(\d{1,2})\s+([a-z]{3})/i.exec(news || '');
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  if (month == null) return null;
  const ref = newsAdded ? new Date(newsAdded) : new Date();
  let d = new Date(Date.UTC(ref.getUTCFullYear(), month, Number(m[1])));
  if (d < ref - 31 * 864e5) d = new Date(Date.UTC(ref.getUTCFullYear() + 1, month, Number(m[1]))); // "03 Jan" said in December
  return d;
}

/**
 * Chance (0–1) he is available in a gameweek.
 * @param {number} ahead     gameweeks after the next one (0 = the next gameweek)
 * @param {string} deadline  that gameweek's deadline (to compare with a return date)
 */
export function availability(model, p, ahead, deadline) {
  const W = model.W;
  if (p.removed || p.status === 'u') return 0; // u = left the club or on loan
  if (p.status === 'a') return (p.chance_of_playing_next_round ?? 100) / 100;

  // A return date in the news: out until then, then likely (75%) to be involved.
  const back = returnDateFromNews(p.news, p.news_added);
  if (p.status === 'n' && !back) return 0; // n = not available, e.g. can't face his parent club
  if (back && deadline) {
    if (new Date(deadline) < back) return 0;
    if (ahead === 0) return Math.max(0.75, (p.chance_of_playing_next_round ?? 0) / 100);
    return 0.75;
  }
  // Long-term injuries with no date stay out of the whole projection.
  if (/unknown return|rest of the season|long[- ]term/i.test(p.news || '')) return 0;
  const now = p.chance_of_playing_next_round ?? W.unknownFlagChance;
  return clamp(now + W.injuryRecoveryPerGw * ahead, 0, 100) / 100;
}

// With nothing else to go on (a new signing at the start of a season), dearer
// players are more likely to start. Rough, and replaced by real starts quickly.
export function priceStartGuess(p) {
  const floor = { GKP: 40, DEF: 40, MID: 45, FWD: 45 }[p.position] ?? 45;
  return clamp(((p.now_cost || 0) - floor) / 25, 0.1, 0.9);
}

/**
 * Chance (0–1) a fit player starts, `ahead` gameweeks after the next one. Learned from
 * 30,000 player-matches over four seasons (settings: startModel in config/weights.js).
 * It looks at which of the last 6 matches he started, not just how many; whether he was
 * left out completely or played the full 90 last time; the season so far; short rests;
 * and whether FPL managers are buying or selling him, which often reveals team news.
 */
export function startChance(model, p, ahead) {
  const { W, recent, fieldIndex: F, teamMatches } = model;
  const c = W.startModel?.[Math.min(ahead, W.startModel.length - 1)];
  const list = teamMatches?.get(p.team);
  if (!c || !list || list.done.length < 6 || !(model.strength.get(p.team)?.played >= 6)) return null;
  const rows = new Map((recent.players[p.id] || []).map((r) => [r[F.gw], r]));
  const last = list.done.slice(-6).reverse().map((gw) => {
    const r = rows.get(gw);
    const n = list.count.get(gw);
    return { start: r ? Math.min(1, r[F.starts] / n) : 0, mins: r ? r[F.minutes] / n : 0 };
  });
  const l = last.map((x) => x.start);
  const season = clamp((p.starts || 0) / model.strength.get(p.team).played, 0, 1);
  const short = list.rest != null && list.rest <= 4 ? 1 : 0;
  const owners = Math.max(5000, ((Number(p.selected_by_percent) || 0) / 100) * (model.totalPlayers || 0));
  const crowd = model.totalPlayers ? clamp(((p.transfers_in_event || 0) - (p.transfers_out_event || 0)) / owners, -0.3, 0.5) : 0;
  const gk = p.position === 'GKP' ? 1 : 0;
  const z = c.one + c.l1 * l[0] + c.l2 * l[1] + c.l3 * l[2] + (c.l46 * (l[3] + l[4] + l[5])) / 3 + c.season * season
    + (last[0].mins === 0 ? c.zero : 0) + (last[0].mins >= 85 ? c.full : 0) + c.short * short + c.shortl1 * short * l[0]
    + c.crowd * crowd + (l.every((x) => x === 0) ? c.none : 0) + gk * (c.gk1 * l[0] + c.gk0 * (1 - l[0]));
  return 1 / (1 + Math.exp(-z));
}

/** How often he starts when fit, and how long he plays when he does. */
export function minutesProfile(model, p) {
  const { W, strength, recent, recentMatches, fieldIndex: F } = model;
  const teamPlayed = strength.get(p.team)?.played || 0;
  const ls = model.last?.players?.[p.code];
  let seasonStart = teamPlayed ? clamp((p.starts || 0) / teamPlayed, 0, 1) : 0;
  // Early in a season (or with last season's numbers), start from a guess and let
  // this season's starts take over as they build up.
  if (ls || teamPlayed < W.teamShrinkMatches) {
    const guess = ls?.teamMatches ? clamp(ls.starts / ls.teamMatches, 0, 1) : priceStartGuess(p);
    const k = W.startShrinkMatches;
    seasonStart = clamp(((p.starts || 0) + guess * k) / (teamPlayed + k), 0, 1);
  }
  const rows = recent.players[p.id] || [];
  const rMatches = recentMatches.get(p.team) || 0;
  const recentStart = rMatches ? clamp(rows.reduce((a, r) => a + r[F.starts], 0) / rMatches, 0, 1) : seasonStart;
  const pStart = W.recentStartsWeight * recentStart + (1 - W.recentStartsWeight) * seasonStart;
  const minsPerStart = p.starts ? clamp(p.minutes / p.starts, 30, 90)
    : ls?.starts ? clamp(ls.minutes / ls.starts, 30, 90) : 70;
  const p60GivenStart = clamp((minsPerStart - 45) / 40, 0.1, 0.97);
  return { pStart: startChance(model, p, 0) ?? pStart, minsPerStart, p60GivenStart };
}

/**
 * Projected points for one player in one fixture, with a breakdown.
 * @param {object} fx  { opponent, home }
 * @param {number} avail chance he's available (0–1)
 */
export function fixturePoints(model, p, rates, mins, fx, avail) {
  const { W, scoring: S, strength, leagueAvg } = model;
  const pos = p.position;
  const own = strength.get(p.team);
  const opp = strength.get(fx.opponent);
  const homeF = fx.home ? W.homeAdvantage : 1 / W.homeAdvantage;

  // Goals we expect each side to score in this match.
  const teamGoals = leagueAvg * own.attack * opp.defence * homeF;
  const oppGoals = leagueAvg * opp.attack * own.defence / homeF;
  // His attacking rates were earned against average opponents; scale for this one.
  const attackFactor = teamGoals / (leagueAvg * own.attack);

  const subChance = W.subAppearanceChance;
  const pStart = avail * mins.pStart;
  const pSub = avail * (1 - mins.pStart) * subChance;
  const p60 = pStart * mins.p60GivenStart;
  const pPlay = pStart + pSub;
  const expMin = pStart * mins.minsPerStart + pSub * W.subMinutes;
  const m90 = expMin / 90;

  const parts = {};
  parts.appearance = (S.long_play ?? 2) * p60 + (S.short_play ?? 1) * (pPlay - p60);
  const attackScale = W.attackScale ?? 1;
  parts.goals = rates.xg * attackFactor * m90 * (S.goals_scored?.[pos] ?? 0) * attackScale;
  parts.assists = rates.xa * attackFactor * m90 * (S.assists ?? 3) * attackScale;
  parts.cleanSheet = (S.clean_sheets?.[pos] ?? 0) * p60 * Math.exp(-oppGoals);
  parts.conceded = (S.goals_conceded?.[pos] ?? 0) * expectedConcededDeductions(oppGoals) * p60;
  parts.saves = pos === 'GKP' ? ((rates.saves * (oppGoals / leagueAvg) * m90) / 3) * (S.saves ?? 1) : 0;
  const threshold = W.defconThreshold[pos];
  parts.defcon = threshold
    ? (S.defensive_contribution?.[pos] ?? 0) * pStart * poissonAtLeast((rates.dc * mins.minsPerStart) / 90, threshold)
    : 0;
  parts.bonus = rates.bonus * m90 * (S.bonus ?? 1);
  parts.cards = ((S.yellow_cards ?? -1) * rates.yc + (S.red_cards ?? -3) * rates.rc) * m90;

  // The wisdom of the crowd: millions of managers (and the experts they follow) know things
  // the numbers don't. Popular players score a little more than their stats suggest.
  if (W.crowdTrust && p.selected_by_percent != null) {
    const own = Math.sqrt(clamp(Number(p.selected_by_percent) / 100, 0, 1));
    const stats = Object.values(parts).reduce((a, b) => a + b, 0);
    parts.crowd = W.crowdTrust * pPlay * (0.3 + 1.07 * own - 0.126 * stats);
  }

  const xp = Object.values(parts).reduce((a, b) => a + b, 0);
  return { opponent: fx.opponent, home: fx.home, xp, parts, teamGoals, oppGoals, pStart, p60, pPlay, expMin };
}

/**
 * Projects one player over a range of gameweeks.
 * @returns {{ id, rates, mins, gws: { [gw]: { xp, fixtures: [...] , avail } }, total, ifStarts }}
 *   ifStarts: points in the first gameweek if he's certain to start
 */
export function projectPlayer(model, p, fromGw, toGw) {
  const rates = playerRates(model, p);
  const mins = minutesProfile(model, p);
  const sure = { ...mins, pStart: 1 }; // for "what if he starts?"
  let ifStarts = 0;
  const gws = {};
  let total = 0;
  for (let gw = fromGw; gw <= toGw; gw++) {
    const avail = availability(model, p, gw - fromGw, model.deadlines.get(gw));
    const later = gw > fromGw ? startChance(model, p, gw - fromGw) : null;
    const m = p.willStart && gw === fromGw ? sure : later == null ? mins : { ...mins, pStart: later };
    const fxs = [];
    for (const f of model.fixtures) {
      if (f.event !== gw) continue;
      if (f.team_h === p.team) fxs.push(fixturePoints(model, p, rates, m, { opponent: f.team_a, home: true }, avail));
      else if (f.team_a === p.team) fxs.push(fixturePoints(model, p, rates, m, { opponent: f.team_h, home: false }, avail));
    }
    if (gw === fromGw) ifStarts = fxs.reduce((a, f) => a + fixturePoints(model, p, rates, sure, f, 1).xp, 0);
    const xp = fxs.reduce((a, f) => a + f.xp, 0);
    gws[gw] = { xp, fixtures: fxs, avail };
    total += xp;
  }
  return { id: p.id, rates, mins, gws, total, ifStarts };
}

/** Projects every player. Returns a Map of playerId → projection. */
export function projectAll(model, players, fromGw, toGw) {
  return new Map(players.map((p) => [p.id, projectPlayer(model, p, fromGw, toGw)]));
}
