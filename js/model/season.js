// Everything to do with the season changing over, so the site keeps working
// year after year without code changes.
//
//  - Which season is it? ("2026/27"), worked out from the gameweek dates.
//  - What phase are we in? pre-season, in season, or season finished.
//  - At the end of each season, a small snapshot of every player's and team's
//    numbers is saved (data/last-season.json). In the first weeks of the next
//    season, when there's little new data, the model leans on that snapshot.
//    Players and clubs are matched by their permanent FPL "code", because the
//    normal ids are re-numbered every season.

/** "2026/27" for the season whose first deadline is in August 2026. */
export function seasonLabel(events) {
  const first = events?.[0]?.deadline_time;
  if (!first) return null;
  const y = new Date(first).getUTCFullYear();
  return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}

/** Turns "2026/27" into "2026-27" for file names. */
export const seasonFileName = (label) => label.replace('/', '-');

/** True once the last gameweek is finished and its points are final. */
export function isSeasonComplete(events) {
  if (!events?.length) return false;
  const last = events[events.length - 1];
  return events.every((e) => e.finished) && !!last.data_checked;
}

/**
 * Where we are in the season.
 *  'finished'    no more deadlines this season (the summer break)
 *  'pre-season'  new season set up, GW1 not played yet
 *  'live'        in season
 */
export function seasonPhase(events) {
  const next = events?.find((e) => e.is_next);
  if (!next) return events?.some((e) => e.is_current || e.finished) ? 'finished' : 'pre-season';
  if (!events.some((e) => e.finished || e.is_current)) return 'pre-season';
  return 'live';
}

/**
 * What the site should do about your team.
 *  'ok'          we have your squad
 *  'no-id'       no team ID in config/team.json
 *  'wrong-season' the team ID in config is for an earlier season (IDs change each year)
 *  'not-found'   the FPL site says that team doesn't exist (yet)
 *  'no-squad'    the team exists but hasn't got a public squad yet (before your first deadline)
 */
export function teamState(meta, team) {
  if (meta?.teamStatus && meta.teamStatus !== 'ok') return meta.teamStatus;
  if (!team) return meta?.teamId ? 'not-found' : 'no-id';
  if (!team.picks?.length) return 'no-squad';
  return 'ok';
}

/**
 * The end-of-season snapshot. Kept small: totals for each player who played,
 * and each club's attack and defence strength (from the model).
 * @param {object} a
 * @param {object} a.bootstrap  trimmed bootstrap (players need `code`, teams need `code`)
 * @param {object} a.model      from buildModel()
 */
export function buildArchive({ bootstrap, model, savedAt = new Date().toISOString() }) {
  const teamCode = new Map(bootstrap.teams.map((t) => [t.id, t.code]));
  const players = {};
  for (const p of bootstrap.players) {
    if (!p.minutes || p.code == null) continue;
    players[p.code] = {
      name: p.web_name, pos: p.position, team: teamCode.get(p.team),
      teamMatches: model.strength.get(p.team)?.played || 0,
      minutes: p.minutes, starts: p.starts || 0,
      xg: p.expected_goals || 0, xa: p.expected_assists || 0, dc: p.defensive_contribution || 0,
      saves: p.saves || 0, bonus: p.bonus || 0, yc: p.yellow_cards || 0, rc: p.red_cards || 0,
      points: p.total_points || 0,
    };
  }
  const teams = {};
  for (const t of bootstrap.teams) {
    const s = model.strength.get(t.id);
    if (s) teams[t.code] = { name: t.short_name, attack: +s.attack.toFixed(3), defence: +s.defence.toFixed(3) };
  }
  const prior = {};
  for (const [pos, r] of Object.entries(model.prior)) {
    prior[pos] = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(4)]));
  }
  return { season: seasonLabel(bootstrap.events), savedAt, leagueAvg: +model.leagueAvg.toFixed(3), prior, teams, players };
}
