// "How did the predictions do?": compares what the site predicted before a
// gameweek's deadline with what players actually scored.

/** Actual points per player in a gameweek, from recent.json (adds up double gameweeks). */
export function actualPoints(recent, gw) {
  const iPts = recent.fields.indexOf('points');
  const iMin = recent.fields.indexOf('minutes');
  const out = new Map();
  for (const [id, rows] of Object.entries(recent.players)) {
    for (const r of rows) {
      if (r[0] !== gw) continue;
      const cur = out.get(Number(id)) || { points: 0, minutes: 0 };
      out.set(Number(id), { points: cur.points + r[iPts], minutes: cur.minutes + r[iMin] });
    }
  }
  return out;
}

/**
 * @param {object} pred  predictions.json entry for the gameweek ({ xp: {id: points} })
 * @param {Map} actual   from actualPoints
 * @param {object[]|null} picks your picks for that gameweek (with multipliers), if known
 */
export function predictionReport(pred, actual, picks = null) {
  const xpOf = (id) => pred.xp[id] ?? 0;
  const ptsOf = (id) => actual.get(id)?.points ?? 0;

  // Players who played, or were predicted to: how far out was the site on average?
  const ids = new Set([...Object.keys(pred.xp).map(Number), ...[...actual].filter(([, a]) => a.minutes > 0).map(([id]) => id)]);
  let err = 0;
  for (const id of ids) err += Math.abs(xpOf(id) - ptsOf(id));
  const mae = ids.size ? err / ids.size : 0;

  const top = Object.entries(pred.xp).map(([id, xp]) => ({ id: Number(id), xp })).sort((a, b) => b.xp - a.xp).slice(0, 10);
  const topAvgXp = top.reduce((a, t) => a + t.xp, 0) / (top.length || 1);
  const topAvgPts = top.reduce((a, t) => a + ptsOf(t.id), 0) / (top.length || 1);
  const allPlayed = [...actual.values()].filter((a) => a.minutes > 0);
  const avgPlayed = allPlayed.reduce((a, x) => a + x.points, 0) / (allPlayed.length || 1);
  const hits = top.filter((t) => ptsOf(t.id) >= 6).length;

  let team = null;
  if (picks?.length) {
    const xi = picks.filter((p) => p.multiplier > 0);
    const cap = picks.find((p) => p.is_captain);
    team = {
      predicted: xi.reduce((a, p) => a + xpOf(p.element) * p.multiplier, 0),
      actual: xi.reduce((a, p) => a + ptsOf(p.element) * p.multiplier, 0),
      captain: cap ? { id: cap.element, xp: xpOf(cap.element), points: ptsOf(cap.element), multiplier: cap.multiplier || 2 } : null,
    };
  }
  return { mae, count: ids.size, top: top.map((t) => ({ ...t, points: ptsOf(t.id) })), topAvgXp, topAvgPts, avgPlayed, hits, team };
}
