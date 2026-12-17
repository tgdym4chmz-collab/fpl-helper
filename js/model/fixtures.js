// Fixture difficulty: works out each team's run of fixtures and spots blank and
// double gameweeks. Uses FPL's own difficulty ratings (1 = easiest, 5 = hardest).

/**
 * A team's fixtures for a range of gameweeks, grouped by gameweek.
 * Returns [{ gw, matches: [{ opponent, home, difficulty }] }]
 * An empty `matches` list is a blank gameweek; two or more is a double.
 */
export function teamFixtures(fixtures, teamId, fromGw, toGw) {
  const out = [];
  for (let gw = fromGw; gw <= toGw; gw++) out.push({ gw, matches: [] });
  for (const f of fixtures) {
    if (f.event == null || f.event < fromGw || f.event > toGw) continue;
    const slot = out[f.event - fromGw];
    if (f.team_h === teamId) slot.matches.push({ opponent: f.team_a, home: true, difficulty: f.team_h_difficulty });
    else if (f.team_a === teamId) slot.matches.push({ opponent: f.team_h, home: false, difficulty: f.team_a_difficulty });
  }
  return out;
}

/**
 * "Ease score" of a run of fixtures: each match scores (6 − difficulty), so an
 * easy (1) match scores 5 and a hard (5) match scores 1. A blank scores 0 and a
 * double scores both matches, which is why doubles rise to the top.
 */
export function easeScore(run) {
  let score = 0;
  for (const { matches } of run) for (const m of matches) score += 6 - m.difficulty;
  return score;
}

/**
 * One row per team, sorted with the best (easiest) run first.
 * @returns [{ team, run, ease, avgDifficulty, matches, blanks, doubles }]
 */
export function fixtureTable(fixtures, teams, fromGw, toGw) {
  return teams
    .map((team) => {
      const run = teamFixtures(fixtures, team.id, fromGw, toGw);
      const all = run.flatMap((r) => r.matches);
      return {
        team,
        run,
        ease: easeScore(run),
        matches: all.length,
        avgDifficulty: all.length ? all.reduce((s, m) => s + m.difficulty, 0) / all.length : null,
        blanks: run.filter((r) => r.matches.length === 0).map((r) => r.gw),
        doubles: run.filter((r) => r.matches.length > 1).map((r) => r.gw),
      };
    })
    .sort((a, b) => b.ease - a.ease || (a.avgDifficulty ?? 9) - (b.avgDifficulty ?? 9) || a.team.name.localeCompare(b.team.name));
}

/**
 * For each gameweek, which teams have no match (blank) or more than one (double).
 * @returns [{ gw, blank: [teamId], double: [teamId] }]
 */
export function blankDoubleSummary(fixtures, teamIds, fromGw, toGw) {
  const out = [];
  for (let gw = fromGw; gw <= toGw; gw++) {
    const count = new Map(teamIds.map((id) => [id, 0]));
    for (const f of fixtures) {
      if (f.event !== gw) continue;
      count.set(f.team_h, (count.get(f.team_h) || 0) + 1);
      count.set(f.team_a, (count.get(f.team_a) || 0) + 1);
    }
    out.push({
      gw,
      blank: [...count].filter(([, n]) => n === 0).map(([id]) => id),
      double: [...count].filter(([, n]) => n > 1).map(([id]) => id),
    });
  }
  return out;
}

/** Matches that have been postponed and not yet given a new gameweek. */
export function unscheduled(fixtures) {
  return fixtures.filter((f) => f.event == null && !f.finished);
}

// ---------------------------------------------------------------------------
//  Model-based fixture ratings (for planning further ahead)
// ---------------------------------------------------------------------------
// FPL's difficulty ratings are a rough 1–5. The points model can do better: it
// knows each team's real attacking and defensive numbers, so it can say how many
// goals a team is likely to score, and how likely a clean sheet is, in each match.

/** Expected goals for and against, and clean sheet chance, for one match. */
export function matchOutlook(model, teamId, opponent, home) {
  const { W, leagueAvg } = model;
  const own = model.strength.get(teamId);
  const opp = model.strength.get(opponent);
  const homeF = home ? W.homeAdvantage : 1 / W.homeAdvantage;
  const goalsFor = leagueAvg * own.attack * opp.defence * homeF;
  const goalsAgainst = (leagueAvg * opp.attack * own.defence) / homeF;
  return { goalsFor, goalsAgainst, cleanSheet: Math.exp(-goalsAgainst) };
}

// 1 (great) to 5 (poor), so the model's ratings can use the same colours as FPL's.
export const goalsBand = (g) => (g >= 2 ? 1 : g >= 1.6 ? 2 : g >= 1.25 ? 3 : g >= 0.95 ? 4 : 5);
export const cleanSheetBand = (cs) => (cs >= 0.38 ? 1 : cs >= 0.31 ? 2 : cs >= 0.25 ? 3 : cs >= 0.19 ? 4 : 5);

/**
 * fixtureTable() plus the model's view of each match, and totals over the run:
 * expected goals scored (for picking attackers) and expected clean sheets (defenders).
 */
export function outlookTable(model, fixtures, teams, fromGw, toGw) {
  return fixtureTable(fixtures, teams, fromGw, toGw).map((row) => {
    let goals = 0;
    let cleanSheets = 0;
    for (const slot of row.run) {
      for (const m of slot.matches) {
        Object.assign(m, matchOutlook(model, row.team.id, m.opponent, m.home));
        goals += m.goalsFor;
        cleanSheets += m.cleanSheet;
      }
    }
    return { ...row, goals, cleanSheets };
  });
}

/**
 * The rest of the season in blocks of `size` gameweeks, with the best teams to
 * own attackers and defenders from in each block.
 * @returns [{ from, to, attack: [row], defence: [row] }]
 */
export function bestByPeriod(model, fixtures, teams, fromGw, toGw, size = 4, top = 3) {
  const out = [];
  for (let a = fromGw; a <= toGw; a += size) {
    const b = Math.min(a + size - 1, toGw);
    const rows = outlookTable(model, fixtures, teams, a, b);
    out.push({
      from: a, to: b,
      attack: rows.slice().sort((x, y) => y.goals - x.goals).slice(0, top),
      defence: rows.slice().sort((x, y) => y.cleanSheets - x.cleanSheets).slice(0, top),
    });
  }
  return out;
}
