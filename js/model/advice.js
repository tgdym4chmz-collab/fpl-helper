// Turns the saved plan (js/model/gameplan.js) into plain facts for the deadline
// reminder, so the reminder and the website always say the same thing.

/** @returns advice for formatAdvice(), or null when there's no plan for the next deadline */
export function adviceFromPlan(plan, { bootstrap, team }) {
  const next = bootstrap.events.find((e) => e.is_next);
  if (!plan || !next || plan.gw !== next.id) return null;
  const byId = new Map(bootstrap.players.map((p) => [p.id, p]));
  const club = new Map(bootstrap.teams.map((t) => [t.id, t.short_name]));
  const who = (id) => {
    const p = byId.get(id);
    return { id, name: p?.web_name ?? '?', team: club.get(p?.team) ?? '', position: p?.position, price: p?.now_cost ?? 0 };
  };
  const week = (w) => ({
    gw: w.gw, chip: w.chip, ftBefore: w.ftBefore, hits: w.hits, hitCost: w.hitCost, xp: w.xp, formation: w.formation,
    moves: w.moves.map((m) => ({ out: who(m.out), in: who(m.in) })),
    starters: w.starters.map(who), bench: w.bench.map(who), captain: who(w.captain), vice: who(w.vice),
  });
  const weeks = plan.weeks.map(week);
  // Worth checking: doubtful players in this week's team.
  const flagged = [...plan.weeks[0].starters, ...plan.weeks[0].bench].map((id) => byId.get(id))
    .filter((p) => p && (p.status !== 'a' || (p.chance_of_playing_next_round ?? 100) < 100))
    .map((p) => ({ name: p.web_name, news: p.news || 'might not play' }));
  return {
    gw: plan.gw, deadline: next.deadline_time, ft: plan.ft, bank: plan.bank, now: weeks[0], ahead: weeks.slice(1),
    chips: plan.chips, extra: plan.points - plan.doNothing, flagged, hasTeam: !!team?.picks?.length,
  };
}

/** A short "fingerprint" of the decisions, so we can tell if the advice has changed since the last reminder. */
export function adviceFingerprint(a) {
  if (!a) return '';
  const ids = (xs) => xs.map((p) => p.id).sort((x, y) => x - y).join(',');
  return [`chip:${a.now.chip || ''}`, `t:${a.now.moves.map((m) => `${m.out.id}>${m.in.id}`).sort().join(',')}`,
    `c:${a.now.captain.id}`, `v:${a.now.vice.id}`, `xi:${ids(a.now.starters)}`, `b:${ids(a.now.bench)}`].join('|');
}
