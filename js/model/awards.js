// Mini-league awards for a finished gameweek: a bit of fun for the group chat.
// Uses the league table (everyone) and the teams of the managers whose picks
// were downloaded (captain and bench awards only cover those).

/** points(id) → that player's points in the gameweek */
export function leagueAwards(league, managers, points, chipLabels = {}) {
  const es = league.entries;
  if (!es.length) return [];
  const out = [];
  const best = (arr, f) => arr.reduce((b, x) => (f(x) > f(b) ? x : b));
  const worst = (arr, f) => arr.reduce((b, x) => (f(x) < f(b) ? x : b));

  const top = best(es, (e) => e.event_total);
  out.push({ key: 'top', icon: '🏆', title: 'Manager of the week', who: top, text: `${top.event_total} points` });
  const climbers = es.filter((e) => e.last_rank && e.last_rank > e.rank);
  if (climbers.length) {
    const c = best(climbers, (e) => e.last_rank - e.rank);
    out.push({ key: 'climb', icon: '🚀', title: 'Biggest climber', who: c, text: `up ${c.last_rank - c.rank} place${c.last_rank - c.rank === 1 ? '' : 's'} to ${c.rank}` });
  }
  const fallers = es.filter((e) => e.last_rank && e.last_rank < e.rank);
  if (fallers.length) {
    const f = best(fallers, (e) => e.rank - e.last_rank);
    out.push({ key: 'fall', icon: '🪂', title: 'Biggest faller', who: f, text: `down ${f.rank - f.last_rank} place${f.rank - f.last_rank === 1 ? '' : 's'} to ${f.rank}` });
  }

  const teams = es.filter((e) => managers[e.entry]?.picks?.length).map((e) => {
    const m = managers[e.entry];
    const cap = m.picks.find((p) => p.is_captain);
    const bench = m.active_chip === 'bboost' ? 0 : m.picks.filter((p) => p.position > 11).reduce((a, p) => a + points(p.element), 0);
    return { e, m, cap, capPts: cap ? points(cap.element) * (cap.multiplier || 2) : 0, bench, hit: m.event_transfers_cost || 0 };
  });
  if (teams.length >= 2) {
    const bc = best(teams, (t) => t.capPts);
    out.push({ key: 'cap', icon: '©️', title: 'Best captain', who: bc.e, player: bc.cap?.element, text: `${bc.capPts} points` });
    const wc = worst(teams, (t) => t.capPts);
    if (wc.capPts < bc.capPts) out.push({ key: 'capfail', icon: '🤦', title: 'Captain fail', who: wc.e, player: wc.cap?.element, text: `${wc.capPts} points` });
    const bb = best(teams, (t) => t.bench);
    if (bb.bench > 0) out.push({ key: 'bench', icon: '🪑', title: 'Most points on the bench', who: bb.e, text: `${bb.bench} points left on the bench` });
    const hit = best(teams, (t) => t.hit);
    if (hit.hit > 0) out.push({ key: 'hit', icon: '💸', title: 'Biggest hit', who: hit.e, text: `−${hit.hit} points` });
    const chips = teams.filter((t) => t.m.active_chip);
    if (chips.length) out.push({ key: 'chip', icon: '🃏', title: 'Chips played', who: null, text: chips.map((t) => `${t.e.team} (${chipLabels[t.m.active_chip] || t.m.active_chip})`).join(', ') });
  }
  const spoon = worst(es, (e) => e.event_total);
  if (spoon !== top) out.push({ key: 'spoon', icon: '🥄', title: 'Wooden spoon', who: spoon, text: `${spoon.event_total} points` });
  return out;
}
