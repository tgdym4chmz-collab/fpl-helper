// Loads the JSON files saved by the GitHub Action and builds handy lookups.

async function load(name, optional = false) {
  const res = await fetch(`data/${name}?v=${Date.now()}`); // ?v= stops the browser using an old copy
  if (!res.ok) {
    if (optional) return null;
    throw new Error(`Could not load data/${name} (HTTP ${res.status})`);
  }
  return res.json();
}

export async function loadAll() {
  const [meta, bootstrap, fixtures, recent, team] = await Promise.all([
    load('meta.json'), load('bootstrap.json'), load('fixtures.json'), load('recent.json'), load('team.json', true),
  ]);
  const playersById = new Map(bootstrap.players.map((p) => [p.id, p]));
  const teamsById = new Map(bootstrap.teams.map((t) => [t.id, t]));
  const nextEvent = bootstrap.events.find((e) => e.is_next) || null;
  const currentEvent = bootstrap.events.find((e) => e.is_current) || null;
  return { meta, bootstrap, fixtures, recent, team, playersById, teamsById, nextEvent, currentEvent };
}

/**
 * A team's fixtures for a range of gameweeks, grouped by gameweek.
 * Returns [{ gw, matches: [{ opponent, home, difficulty }] }] — an empty `matches`
 * list means a blank gameweek, two entries means a double.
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
