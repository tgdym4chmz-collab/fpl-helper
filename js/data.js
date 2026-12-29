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
  const meta = await load('meta.json');
  const [bootstrap, fixtures, recent, team, rivals, lastSeason, predictions, myGws, savedPlan] = await Promise.all([
    load('bootstrap.json'), load('fixtures.json'), load('recent.json'),
    meta.teamStatus && meta.teamStatus !== 'ok' && meta.teamStatus !== 'no-squad' ? null : load('team.json', true),
    load('rivals.json', true),
    meta.hasLastSeason ? load('last-season.json', true) : null, // only exists after a season has ended
    meta.hasPredictions ? load('predictions.json', true) : null,
    meta.hasMyGws ? load('my-gws.json', true) : null,
    load('plan.json', true),
  ]);
  const playersById = new Map(bootstrap.players.map((p) => [p.id, p]));
  const teamsById = new Map(bootstrap.teams.map((t) => [t.id, t]));
  const nextEvent = bootstrap.events.find((e) => e.is_next) || null;
  const currentEvent = bootstrap.events.find((e) => e.is_current) || null;
  return { meta, bootstrap, fixtures, recent, team, rivals, lastSeason, predictions, myGws, savedPlan, playersById, teamsById, nextEvent, currentEvent };
}
