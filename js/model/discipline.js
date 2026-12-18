// Suspension watch. Premier League rules (checked for 2026/27): 5 yellow cards
// before the end of a club's 19th league match = 1-match ban; 10 by the end of
// its 32nd = 2-match ban; 15 by the end of the season = 3-match ban.
// The cut-offs count each club's own matches, not gameweeks, so postponed games matter.

export const CARD_RULES = [
  { cards: 5, byMatch: 19, ban: 1 },
  { cards: 10, byMatch: 32, ban: 2 },
  { cards: 15, byMatch: 38, ban: 3 },
];

/** How many league matches each club has finished. */
export function matchesPlayed(fixtures) {
  const n = new Map();
  for (const f of fixtures) {
    if (!f.finished) continue;
    n.set(f.team_h, (n.get(f.team_h) || 0) + 1);
    n.set(f.team_a, (n.get(f.team_a) || 0) + 1);
  }
  return n;
}

/**
 * The next card threshold a player could still reach, or null if none applies.
 * @returns {{ cards, needed, threshold, ban, matchesLeft } | null}
 *   matchesLeft = club matches still to play before the cut-off.
 */
export function suspensionRisk(p, played) {
  const cards = p.yellow_cards ?? 0;
  for (const r of CARD_RULES) {
    if (cards >= r.cards) continue; // already past this one
    const matchesLeft = r.byMatch - played;
    if (matchesLeft <= 0) continue; // cut-off has passed
    return { cards, needed: r.cards - cards, threshold: r.cards, ban: r.ban, matchesLeft };
  }
  return null;
}

/** A plain-English warning when a player is one (or two) bookings from a ban. */
export function suspensionText(p, played, maxNeeded = 1) {
  const r = suspensionRisk(p, played);
  if (!r || r.needed > maxNeeded) return '';
  const ban = r.ban === 1 ? 'a one-match ban' : `a ${r.ban}-match ban`;
  return `${r.cards} yellow cards: ${r.needed === 1 ? 'one more' : `${r.needed} more`} in the next ${r.matchesLeft} match${r.matchesLeft === 1 ? '' : 'es'} means ${ban}`;
}
