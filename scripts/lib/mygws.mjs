// A record of your picks each gameweek (the public FPL data only shows the latest),
// so the site can review past gameweeks. data/my-gws.json =
// { season, gws: { "16": { picks, chip, hitCost, transfers: [{in, out}] } } }

export const KEEP = 10;

export function updateMyGws(old, { season, team }) {
  const rec = old && old.season === season ? { season, gws: { ...old.gws } } : { season, gws: {} };
  const gw = team?.picks_event;
  if (!gw || !team.picks?.length) return rec;
  rec.gws[gw] = {
    picks: team.picks.map((p) => ({ element: p.element, position: p.position, multiplier: p.multiplier, is_captain: !!p.is_captain, is_vice_captain: !!p.is_vice_captain })),
    chip: team.active_chip || null,
    hitCost: team.entry_history?.event_transfers_cost || 0,
    transfers: (team.transfers || []).filter((t) => t.event === gw).map((t) => ({ in: t.element_in, out: t.element_out })),
  };
  const keep = Object.keys(rec.gws).map(Number).sort((a, b) => a - b).slice(-KEEP);
  rec.gws = Object.fromEntries(keep.map((g) => [g, rec.gws[g]]));
  return rec;
}
