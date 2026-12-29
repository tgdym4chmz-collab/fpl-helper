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

const plays = (p) => Math.min(1, Math.max(0, p.pPlay ?? 1));

/**
 * What the bench adds through automatic subs: each sub comes on only if enough starters
 * don't play at all. Assumes players miss out independently, and ignores the rare times
 * a sub is blocked by the formation rules.
 * @param {Array} bench in FPL order, with xp and pPlay
 */
export function subsValue(starters, bench) {
  const isGk = (p) => p.position === 'GKP';
  let value = 0;
  const gk = starters.find(isGk);
  const benchGk = bench.find(isGk);
  if (gk && benchGk) value += (1 - plays(gk)) * benchGk.xp;
  // Chance that 0, 1, 2 or 3+ outfield starters are missing.
  let missing = [1, 0, 0, 0];
  for (const p of starters) {
    if (isGk(p)) continue;
    const q = 1 - plays(p);
    const next = [0, 0, 0, 0];
    missing.forEach((m, n) => { next[n] += m * (1 - q); next[Math.min(3, n + 1)] += m * q; });
    missing = next;
  }
  for (const sub of bench) {
    if (isGk(sub)) continue;
    value += (1 - missing[0]) * sub.xp;
    // If this sub plays, one gap is filled for the next sub.
    const next = [missing[0], 0, 0, 0];
    for (let n = 1; n < 4; n++) { next[n - 1] += missing[n] * plays(sub); next[n] += missing[n] * (1 - plays(sub)); }
    missing = next;
  }
  return value;
}

/** Points expected from a full team: starters, captain (or vice if the captain misses out) and automatic subs. */
export const teamValue = (starters, bench, captain, vice) => starters.reduce((a, p) => a + p.xp, 0)
  + subsValue(starters, bench) + captain.xp + (1 - plays(captain)) * (vice?.xp ?? 0);

/**
 * Chooses the starting XI and bench order expected to score most, counting automatic subs:
 * a player who might be rested costs less if a good sub is ready to come on.
 * @param {Array} squad  15 players: { id, position, xp, pPlay }
 * @returns {{ starters, bench, formation, total }}
 *   bench is in FPL order: backup goalkeeper first, then the outfield subs.
 *   total is the starters' expected points alone.
 */
export function pickLineup(squad) {
  const gks = squad.filter((p) => p.position === 'GKP').sort(byXpDesc);
  const out = squad.filter((p) => p.position !== 'GKP').sort(byXpDesc);
  const all = { DEF: 0, MID: 0, FWD: 0 };
  for (const p of out) all[p.position]++;
  const benchSize = out.length - 10;
  let best = null;
  const consider = (benched) => {
    const left = { ...all };
    for (const p of benched) left[p.position]--;
    for (const pos of ['DEF', 'MID', 'FWD']) if (left[pos] < FORMATION_LIMITS[pos][0] || left[pos] > FORMATION_LIMITS[pos][1]) return;
    const starters = [gks[0], ...out.filter((p) => !benched.includes(p))];
    const total = starters.reduce((a, p) => a + p.xp, 0);
    // Two sensible bench orders: most points overall, or most points if they do play.
    const orders = [benched];
    const ifPlays = [...benched].sort((a, b) => b.xp / Math.max(0.05, plays(b)) - a.xp / Math.max(0.05, plays(a)));
    if (ifPlays.some((p, i) => p !== benched[i])) orders.push(ifPlays);
    for (const order of orders) {
      const bench = [...gks.slice(1), ...order];
      const value = total + subsValue(starters, bench);
      if (!best || value > best.value + 1e-9) best = { starters, bench, total, value, left };
    }
  };
  // Try every possible bench, weakest players first (so ties leave the weakest out).
  const choose = (before, benched) => {
    if (benched.length === benchSize) { consider(benched); return; }
    for (let i = before - 1; i >= 0; i--) choose(i, [out[i], ...benched]);
  };
  if (gks.length && benchSize >= 0) choose(out.length, []);
  if (!best) throw new Error('Squad cannot make a legal formation');
  const order = ['GKP', 'DEF', 'MID', 'FWD'];
  return {
    starters: best.starters.sort((a, b) => order.indexOf(a.position) - order.indexOf(b.position) || byXpDesc(a, b)),
    bench: best.bench,
    formation: `${best.left.DEF}-${best.left.MID}-${best.left.FWD}`,
    total: best.total,
  };
}

/**
 * Captain and vice-captain, chosen as a pair. A player's expected points already allow for
 * the chance of not playing, and if the captain doesn't play the vice counts double instead.
 * So a captain's worth = own points + (chance of missing out × the vice's points).
 * On past seasons this beat marking doubtful captains down. Anyone less than 60% likely to
 * play is ruled out, though: a guess about a serious doubt isn't worth the armband.
 */
export function pickCaptains(starters) {
  const byXp = starters.slice().sort((a, b) => b.xp - a.xp || a.id - b.id);
  const viceFor = (c) => byXp.find((p) => p !== c);
  const worth = (c) => c.xp + (1 - plays(c)) * (viceFor(c)?.xp ?? 0);
  const likely = (p) => (plays(p) >= 0.6 ? 1 : 0);
  const ranked = byXp.slice().sort((a, b) => likely(b) - likely(a) || worth(b) - worth(a) || a.id - b.id);
  return { captain: ranked[0], vice: viceFor(ranked[0]), ranked };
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
  const cap = pickCaptains(lu.starters).captain;
  const bench = lu.bench.reduce((a, p) => a + p.xp, 0);
  return lu.total + cap.xp + W.benchWeight * bench;
}
