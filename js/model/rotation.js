// Busy periods (like Christmas): matches that come soon after a team's previous one.
// Managers rest players more then, so a player who doesn't always start is a bigger
// risk. FPL data only has Premier League matches, so cup games aren't counted.

export const SHORT_REST_DAYS = 4;

/** Map of "team:fixtureId" → days since that team's previous league match. */
export function restDays(fixtures) {
  const byTeam = new Map();
  for (const f of fixtures) {
    if (!f.kickoff_time) continue;
    for (const t of [f.team_h, f.team_a]) {
      if (!byTeam.has(t)) byTeam.set(t, []);
      byTeam.get(t).push(f);
    }
  }
  const out = new Map();
  for (const [t, list] of byTeam) {
    list.sort((a, b) => new Date(a.kickoff_time) - new Date(b.kickoff_time));
    for (let i = 1; i < list.length; i++) {
      out.set(`${t}:${list[i].id}`, (new Date(list[i].kickoff_time) - new Date(list[i - 1].kickoff_time)) / 864e5);
    }
  }
  return out;
}

/**
 * Your players with a short-rest match in the given gameweeks who don't always start.
 * @returns {{ id, gw, days, opponent, home, pStart }[]} riskiest first
 */
export function rotationRisks({ squad, fixtures, proj, gws, maxStart = 0.95 }) {
  const rest = restDays(fixtures);
  const out = [];
  for (const p of squad) {
    const pStart = proj.get(p.id)?.mins?.pStart ?? 1;
    if (pStart >= maxStart) continue;
    for (const f of fixtures) {
      if (!gws.includes(f.event) || (f.team_h !== p.team && f.team_a !== p.team)) continue;
      const days = rest.get(`${p.team}:${f.id}`);
      if (days != null && days < SHORT_REST_DAYS) {
        out.push({ id: p.id, gw: f.event, days, opponent: f.team_h === p.team ? f.team_a : f.team_h, home: f.team_h === p.team, pStart });
      }
    }
  }
  return out.sort((a, b) => a.pStart - b.pStart || a.gw - b.gw);
}

/** Gameweeks (of those given) where at least one team plays on short rest. */
export function busyGameweeks(fixtures, gws) {
  const rest = restDays(fixtures);
  return gws.filter((gw) => fixtures.some((f) => f.event === gw
    && [f.team_h, f.team_a].some((t) => (rest.get(`${t}:${f.id}`) ?? 99) < SHORT_REST_DAYS)));
}
