// Picks the best starting XI, bench order, captain and vice-captain.

// FPL formation rules: 1 goalkeeper, 3–5 defenders, 2–5 midfielders, 1–3 forwards.
export const FORMATION_LIMITS = { GKP: [1, 1], DEF: [3, 5], MID: [2, 5], FWD: [1, 3] };

const byXpDesc = (a, b) => b.xp - a.xp || b.pPlay - a.pPlay || a.id - b.id;

/** All legal formations, e.g. { DEF: 4, MID: 4, FWD: 2 }. */
export function formations() {
  const out = [];
  for (let d = 3; d <= 5; d++) for (let m = 2; m <= 5; m++) for (let f = 1; f <= 3; f++) {
    if (d + m + f === 10) out.push({ GKP: 1, DEF: d, MID: m, FWD: f });
  }
  return out;
}

/**
 * Chooses the 11 starters with the highest total expected points that make a legal formation.
 * @param {Array} squad  15 players: { id, position, xp, pPlay }
 * @returns {{ starters, bench, formation, total }}
 *   bench is in FPL order: backup goalkeeper first, then outfield players best first.
 */
export function pickLineup(squad) {
  const byPos = { GKP: [], DEF: [], MID: [], FWD: [] };
  for (const p of squad) byPos[p.position].push(p);
  for (const k of Object.keys(byPos)) byPos[k].sort(byXpDesc);

  let best = null;
  for (const f of formations()) {
    if (Object.keys(f).some((pos) => byPos[pos].length < f[pos])) continue;
    const starters = Object.keys(f).flatMap((pos) => byPos[pos].slice(0, f[pos]));
    const total = starters.reduce((a, p) => a + p.xp, 0);
    if (!best || total > best.total + 1e-9) best = { starters, total, formation: f };
  }
  if (!best) throw new Error('Squad cannot make a legal formation');

  const inXI = new Set(best.starters.map((p) => p.id));
  const benchGk = byPos.GKP.filter((p) => !inXI.has(p.id));
  const benchOut = squad.filter((p) => p.position !== 'GKP' && !inXI.has(p.id)).sort(byXpDesc);
  const order = ['GKP', 'DEF', 'MID', 'FWD'];
  const starters = best.starters.slice().sort((a, b) => order.indexOf(a.position) - order.indexOf(b.position) || byXpDesc(a, b));
  return {
    starters,
    bench: [...benchGk, ...benchOut],
    formation: `${best.formation.DEF}-${best.formation.MID}-${best.formation.FWD}`,
    total: best.total,
  };
}

/**
 * Captain and vice-captain. A player who might not play is marked down:
 * score = xP × (chance of playing) ^ riskAversion.
 * The vice-captain matters only if the captain doesn't play, so he should be
 * someone likely to play.
 */
export function pickCaptains(starters, riskAversion = 1.5) {
  const scored = starters
    .map((p) => ({ ...p, captainScore: p.xp * Math.pow(Math.max(p.pPlay, 0), riskAversion) }))
    .sort((a, b) => b.captainScore - a.captainScore || a.id - b.id);
  return { captain: scored[0], vice: scored[1], ranked: scored };
}
