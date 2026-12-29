// Players worth considering: for each position, drop anyone who is beaten on both
// price and expected points by several others. Keeps the solver fast.
export function shortlist(pool, value, keep = 4) {
  const out = [];
  for (const pos of ['GKP', 'DEF', 'MID', 'FWD']) {
    const list = pool.filter((p) => p.position === pos)
      .sort((a, b) => a.now_cost - b.now_cost || value(b) - value(a));
    const best = []; // the best values seen so far at this price or less
    for (const p of list) {
      const v = value(p);
      if (best.length < keep || v > best[best.length - 1]) {
        out.push(p);
        best.push(v); best.sort((a, b) => b - a); if (best.length > keep) best.pop();
      }
    }
  }
  return out;
}
