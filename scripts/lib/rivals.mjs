// Mini-league rivals: which leagues and managers to follow, and what to keep.
// Privacy: the repo is public, so managers' real names are NOT saved, only
// their team names, which anyone in the league can already see.

export const RIVALS = {
  maxLeagueSize: 50,     // leagues bigger than this are skipped unless listed in config/team.json
  maxRivalsPerLeague: 12, // in bigger leagues: the top 3 plus those ranked closest to you
  refreshHours: 12,      // re-download rivals' teams this often (and after each deadline)
};

/**
 * Which leagues to follow: those listed in config (leagueIds), otherwise all of
 * your private classic leagues small enough to be a real "mini-league".
 */
export function leaguesToFollow(myLeagues, configIds = []) {
  if (configIds.length) return myLeagues.filter((l) => configIds.includes(l.id)).concat(
    configIds.filter((id) => !myLeagues.some((l) => l.id === id)).map((id) => ({ id, name: `League ${id}` })),
  );
  return myLeagues;
}

/** The managers to follow in one league's standings. */
export function pickRivals(results, myEntry, max = RIVALS.maxRivalsPerLeague) {
  const others = results.filter((r) => r.entry !== myEntry);
  if (others.length <= max) return others;
  const me = results.find((r) => r.entry === myEntry);
  const myRank = me?.rank ?? Infinity;
  const top = others.filter((r) => r.rank <= 3);
  const near = others
    .filter((r) => r.rank > 3)
    .sort((a, b) => Math.abs(a.rank - myRank) - Math.abs(b.rank - myRank) || a.rank - b.rank);
  return [...top, ...near].slice(0, max).sort((a, b) => a.rank - b.rank);
}

/** League table without managers' real names. */
export function trimStandings(data, myEntry) {
  return {
    id: data.league.id,
    name: data.league.name,
    size: data.standings.results.length,
    complete: !data.standings.has_next,
    entries: data.standings.results.map((r) => ({
      entry: r.entry, team: r.entry_name, rank: r.rank, last_rank: r.last_rank,
      total: r.total, event_total: r.event_total, me: r.entry === myEntry,
    })),
  };
}

/** One rival's team for the latest gameweek, plus chips used. */
export function trimManager(picks, history) {
  return {
    picks: (picks?.picks || []).map((p) => ({
      element: p.element, position: p.position, multiplier: p.multiplier,
      is_captain: p.is_captain, is_vice_captain: p.is_vice_captain,
    })),
    active_chip: picks?.active_chip || null,
    bank: picks?.entry_history?.bank ?? null,
    value: picks?.entry_history?.value ?? null,
    event_transfers_cost: picks?.entry_history?.event_transfers_cost ?? 0,
    chips_used: (history?.chips || []).map((c) => ({ name: c.name, event: c.event })),
  };
}
