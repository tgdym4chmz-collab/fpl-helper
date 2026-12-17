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
  const [meta, bootstrap, fixtures, recent, team, rivals, lastSeason] = await Promise.all([
    load('meta.json'), load('bootstrap.json'), load('fixtures.json'), load('recent.json'),
    load('team.json', true), load('rivals.json', true), load('last-season.json', true),
  ]);
  const playersById = new Map(bootstrap.players.map((p) => [p.id, p]));
  const teamsById = new Map(bootstrap.teams.map((t) => [t.id, t]));
  const nextEvent = bootstrap.events.find((e) => e.is_next) || null;
  const currentEvent = bootstrap.events.find((e) => e.is_current) || null;
  return { meta, bootstrap, fixtures, recent, team, rivals, lastSeason, playersById, teamsById, nextEvent, currentEvent };
}
