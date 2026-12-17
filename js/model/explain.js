// Turns the numbers behind a projection into short, plain-English reasons.

export const PART_LABELS = {
  appearance: 'Playing time',
  goals: 'Goals',
  assists: 'Assists',
  cleanSheet: 'Clean sheet',
  conceded: 'Goals conceded',
  saves: 'Saves',
  defcon: 'Defensive contributions',
  bonus: 'Bonus',
  cards: 'Cards',
};

const pct = (x) => `${Math.round(x * 100)}%`;

/** Adds the parts of all of a player's fixtures in one gameweek together. */
export function sumParts(fixtures) {
  const total = {};
  for (const f of fixtures) for (const [k, v] of Object.entries(f.parts)) total[k] = (total[k] || 0) + v;
  return total;
}

/**
 * Reasons and warnings for one player in one gameweek.
 * @param {object} p        the player (from bootstrap)
 * @param {object} proj     projectPlayer() result
 * @param {number} gw
 * @param {object} names    { team: id => short name }
 * @param {object} W        weights
 * @returns {{ fixtureText, reasons: string[], risks: string[] }}
 */
export function explainPlayer(p, proj, gw, names, W) {
  const g = proj.gws[gw];
  const reasons = [];
  const risks = [];

  if (!g || !g.fixtures.length) {
    return { fixtureText: 'No match', reasons: [], risks: ['No match this gameweek (blank)'] };
  }

  const fixtureText = g.fixtures.map((f) => `${names.team(f.opponent)} (${f.home ? 'H' : 'A'})`).join(' + ');
  if (g.fixtures.length > 1) reasons.push(`Double gameweek: ${g.fixtures.length} matches`);

  // The biggest sources of points, ignoring just turning up.
  const parts = sumParts(g.fixtures);
  const top = Object.entries(parts)
    .filter(([k, v]) => k !== 'appearance' && v > 0.25)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  for (const [k, v] of top) reasons.push(`${PART_LABELS[k]} worth ${v.toFixed(1)} pts`);

  const f0 = g.fixtures[0];
  if (['GKP', 'DEF'].includes(p.position)) {
    reasons.push(`${pct(Math.exp(-f0.oppGoals))} clean-sheet chance`);
  } else if (f0.teamGoals >= 1.8) {
    reasons.push(`${names.teamName(p.team)} expected to score ${f0.teamGoals.toFixed(1)}`);
  }

  // Warnings
  if (g.avail === 0) risks.push(p.news ? `Out: ${p.news}` : 'Not expected to be available');
  else if (g.avail < 1) risks.push(`${pct(g.avail)} chance of playing${p.news ? ` — ${p.news}` : ''}`);
  if (g.avail > 0 && proj.mins.pStart < W.rotationRiskBelow) {
    risks.push(`Rotation risk: starts about ${pct(proj.mins.pStart)} of matches lately`);
  }
  if (proj.mins.pStart >= W.rotationRiskBelow && proj.mins.minsPerStart < 70) {
    risks.push(`Often subbed off (about ${Math.round(proj.mins.minsPerStart)} mins a start)`);
  }
  return { fixtureText, reasons, risks };
}
