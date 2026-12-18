// Keeps a record of what the site predicted for each gameweek, saved just before
// its deadline, so the site can later show how close the predictions were.
// data/predictions.json = { season, gws: { "16": { savedAt, deadline, xp: { playerId: points } } } }

export const KEEP_GWS = 10;

/**
 * Returns the updated record. Only changes the entry for `gw`, and only before its
 * deadline (afterwards the prediction is frozen). Starts again for a new season.
 */
export function updatePredictions(old, { season, gw, deadline, proj, now = new Date() }) {
  const rec = old && old.season === season ? { season, gws: { ...old.gws } } : { season, gws: {} };
  if (!gw || !deadline || now >= new Date(deadline)) return rec;
  const xp = {};
  for (const [id, pr] of proj) {
    const v = pr?.gws?.[gw]?.xp ?? 0;
    if (v >= 0.05) xp[id] = Math.round(v * 10) / 10;
  }
  rec.gws[gw] = { savedAt: now.toISOString(), deadline, xp };
  const keep = Object.keys(rec.gws).map(Number).sort((a, b) => b - a).slice(0, KEEP_GWS);
  rec.gws = Object.fromEntries(keep.sort((a, b) => a - b).map((g) => [g, rec.gws[g]]));
  return rec;
}
