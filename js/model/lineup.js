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

/**
 * Your own change to a lineup: start `inId` (from the bench) instead of `outId`.
 * @returns {{ ok: boolean, reason?: string, starters, bench, formation, total }}
 */
export function swapLineup(lineup, inId, outId) {
  const inP = lineup.bench.find((p) => p.id === inId);
  const outP = lineup.starters.find((p) => p.id === outId);
  if (!inP || !outP) return { ok: false, reason: 'Pick one bench player and one starter.' };
  if ((inP.position === 'GKP') !== (outP.position === 'GKP')) return { ok: false, reason: 'A goalkeeper can only swap with the other goalkeeper.' };
  const starters = lineup.starters.map((p) => (p.id === outId ? inP : p));
  const n = { GKP: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of starters) n[p.position]++;
  if (n.DEF < 3) return { ok: false, reason: 'FPL needs at least 3 defenders in your starting XI.' };
  if (n.MID < 2) return { ok: false, reason: 'FPL needs at least 2 midfielders in your starting XI.' };
  if (n.FWD < 1) return { ok: false, reason: 'FPL needs at least 1 forward in your starting XI.' };
  const bench = lineup.bench.map((p) => (p.id === inId ? outP : p));
  return { ok: true, starters, bench, formation: `${n.DEF}-${n.MID}-${n.FWD}`, total: starters.reduce((a, p) => a + p.xp, 0) };
}

const gwPlayChance = (g) => (!g || !g.fixtures.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));

/** Score of a 15-player squad (list of player objects) in one gameweek. */
export function squadScore(players, proj, gw, W) {
  const items = players.map((p) => {
    const g = proj.get(p.id)?.gws[gw];
    return { id: p.id, position: p.position, xp: g?.xp ?? 0, pPlay: gwPlayChance(g) };
  });
  const lu = pickLineup(items);
  const cap = pickCaptains(lu.starters, W.captainRiskAversion).captain;
  const bench = lu.bench.reduce((a, p) => a + p.xp, 0);
  return lu.total + cap.xp + W.benchWeight * bench;
}
