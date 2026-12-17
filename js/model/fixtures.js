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
