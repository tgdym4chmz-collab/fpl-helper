// Gameweek review: how your team is doing (during a gameweek) or did (after it),
// and why. It splits the result into luck (your players scoring more or less than
// expected) and decisions (lineup, captain, transfers), using the predictions the
// site saved before the deadline, so it's judged on what was known at the time.

import { pickLineup } from './lineup.js';

/**
 * @param {object} a
 * @param {{element, position, multiplier, is_captain}[]} a.picks   your picks for the gameweek
 * @param {(id) => object} a.player     player lookup (needs position)
 * @param {(id) => number} a.xpOf       the pre-deadline prediction for the gameweek
 * @param {(id) => number} a.ptsOf      points scored so far in the gameweek
 * @param {(id) => string} a.stateOf    'played' | 'playing' | 'to play' | 'no match'
 * @param {{in, out}[]} a.transfers     transfers made for this gameweek
 * @param {number} a.hitCost            points spent on hits this gameweek
 */
/**
 * FPL's automatic substitutions, as they stand: a starter whose matches are all
 * finished with 0 minutes is replaced by the first bench player (in bench order) who
 * has played, as long as the formation stays legal (a goalkeeper only for a
 * goalkeeper). If the captain didn't play, the vice-captain gets the multiplier.
 * Bench players whose match hasn't been played yet can't come on yet.
 * @returns {{ picks, subs: {out, in}[] }}  picks with updated multipliers
 */
export function applyAutoSubs(picks, player, minsOf, stateOf) {
  const out = picks.map((p) => ({ ...p }));
  const subs = [];
  const pos = (p) => player(p.element)?.position;
  const count = () => {
    const n = { GKP: 0, DEF: 0, MID: 0, FWD: 0 };
    for (const p of out) if (p.multiplier > 0) n[pos(p)]++;
    return n;
  };
  const didNotPlay = (p) => stateOf(p.element) === 'played' && minsOf(p.element) === 0;
  const bench = out.filter((p) => p.multiplier === 0).sort((a, b) => a.position - b.position);
  for (const s of out.filter((p) => p.multiplier > 0 && didNotPlay(p))) {
    for (const b of bench) {
      if (b.used || b.multiplier > 0 || minsOf(b.element) === 0) continue;
      if ((pos(s) === 'GKP') !== (pos(b) === 'GKP')) continue;
      const n = count();
      n[pos(s)]--; n[pos(b)]++;
      if (pos(s) !== 'GKP' && (n.DEF < 3 || n.MID < 2 || n.FWD < 1)) continue;
      b.multiplier = 1; b.used = true;
      const wasCap = s.is_captain ? s.multiplier : 0;
      s.multiplier = 0;
      subs.push({ out: s.element, in: b.element });
      if (wasCap) {
        const vice = out.find((p) => p.is_vice_captain && p.multiplier > 0);
        if (vice) vice.multiplier = wasCap;
      }
      break;
    }
  }
  // Captain who didn't play and wasn't subbed: the vice takes over.
  const cap = out.find((p) => p.is_captain);
  if (cap && didNotPlay(cap) && cap.multiplier > 1) {
    const vice = out.find((p) => p.is_vice_captain && p.multiplier > 0 && !didNotPlay(p));
    if (vice) { vice.multiplier = cap.multiplier; cap.multiplier = 1; }
  }
  return { picks: out.map(({ used, ...p }) => p), subs };
}

export function reviewGameweek({ picks: original, player, xpOf, ptsOf, stateOf, minsOf = null, transfers = [], hitCost = 0 }) {
  const auto = minsOf ? applyAutoSubs(original, player, minsOf, stateOf) : { picks: original, subs: [] };
  const picks = auto.picks;
  const xi = picks.filter((p) => p.multiplier > 0);
  const bench = picks.filter((p) => p.multiplier === 0);
  const sum = (list, f) => list.reduce((a, p) => a + f(p), 0);

  const actual = sum(xi, (p) => ptsOf(p.element) * p.multiplier);
  const expected = sum(xi, (p) => xpOf(p.element) * p.multiplier);
  const waiting = xi.filter((p) => ['to play', 'playing'].includes(stateOf(p.element)));
  const remaining = sum(waiting.filter((p) => stateOf(p.element) === 'to play'), (p) => xpOf(p.element) * p.multiplier);
  const played = xi.filter((p) => stateOf(p.element) === 'played');
  const expectedPlayed = sum(played, (p) => xpOf(p.element) * p.multiplier);
  const actualPlayed = sum(played, (p) => ptsOf(p.element) * p.multiplier);

  // The lineup the site would have picked from your 15, with the saved predictions.
  const items = picks.map((p) => ({ id: p.element, position: player(p.element)?.position, xp: xpOf(p.element), pPlay: 1 }));
  const site = pickLineup(items);
  const siteCap = site.starters.reduce((b, s) => (s.xp > b.xp ? s : b));
  const capMult = picks.find((p) => p.is_captain)?.multiplier || 2;
  const siteActual = sum(site.starters, (s) => ptsOf(s.id)) + ptsOf(siteCap.id) * (capMult - 1);

  const cap = picks.find((p) => p.is_captain);
  const bestXi = xi.reduce((b, p) => (ptsOf(p.element) > ptsOf(b.element) ? p : b), xi[0]);
  const yourStarters = new Set(xi.map((p) => p.element));
  const siteStarters = new Set(site.starters.map((s) => s.id));

  return {
    actual: actual - hitCost,
    actualBeforeHits: actual,
    expected,
    luck: actualPlayed - expectedPlayed, // only players who've finished
    remaining,
    projected: actual - hitCost + remaining,
    playedCount: played.length,
    waitingCount: waiting.length,
    bench: { points: sum(bench, (p) => ptsOf(p.element)), players: bench.map((p) => ({ id: p.element, pts: ptsOf(p.element), xp: xpOf(p.element) })) },
    captain: cap ? { id: cap.element, pts: ptsOf(cap.element), xp: xpOf(cap.element), multiplier: cap.multiplier } : null,
    bestCaptain: bestXi ? { id: bestXi.element, pts: ptsOf(bestXi.element), xp: xpOf(bestXi.element) } : null,
    site: {
      captain: { id: siteCap.id, pts: ptsOf(siteCap.id), xp: siteCap.xp },
      actual: siteActual,
      diff: siteActual - actual, // > 0: the site's lineup would have scored more
      startedNotYou: [...siteStarters].filter((id) => !yourStarters.has(id)),
      youNotSite: [...yourStarters].filter((id) => !siteStarters.has(id)),
    },
    transfers: transfers.map((t) => ({ ...t, inPts: ptsOf(t.in), outPts: ptsOf(t.out) })),
    transferNet: sum(transfers, (t) => ptsOf(t.in) - ptsOf(t.out)) - hitCost,
    hitCost,
    autoSubs: auto.subs,
    picks,
  };
}

/**
 * Plain-English lessons from a finished gameweek. Each is { tone: 'good'|'bad'|'neutral', text }.
 * Honest about luck: a decision is only called a mistake if it looked wrong beforehand too.
 * @param {(id) => string} name
 */
export function gameweekLessons(r, name, { finished = true } = {}) {
  const out = [];
  const fmt = (n) => (Math.round(n * 10) / 10).toString();

  // Luck: how your players did against what was expected.
  if (r.playedCount) {
    if (r.luck <= -8) out.push({ tone: 'bad', text: `Bad luck more than bad choices: the players who've played scored ${fmt(-r.luck)} fewer points than expected. Over a season that evens out.` });
    else if (r.luck >= 8) out.push({ tone: 'good', text: `Your players beat expectations by ${fmt(r.luck)} points. Enjoy it, but don't read too much into one week.` });
  }

  // Captain.
  if (r.captain && r.bestCaptain && finished) {
    const lost = (r.bestCaptain.pts - r.captain.pts) * (r.captain.multiplier - 1);
    if (r.bestCaptain.id === r.captain.id) out.push({ tone: 'good', text: `Captain ${name(r.captain.id)} was your top scorer. 👏` });
    else if (lost >= 6) {
      const gapBefore = r.captain.xp - r.bestCaptain.xp;
      out.push({ tone: gapBefore >= 0.5 ? 'neutral' : 'bad', text: `Captain ${name(r.captain.id)} scored ${r.captain.pts}; ${name(r.bestCaptain.id)} scored ${r.bestCaptain.pts} (${fmt(lost)} more as captain).`
        + (gapBefore >= 0.5 ? ` Beforehand ${name(r.captain.id)} was the better pick (${fmt(r.captain.xp)} v ${fmt(r.bestCaptain.xp)} expected), so it was the right call that didn't come off.`
          : ` Beforehand they were close (${fmt(r.captain.xp)} v ${fmt(r.bestCaptain.xp)}), so either was reasonable.`) });
    }
  }

  // Bench and lineup.
  if (r.bench.points >= 8) {
    const top = r.bench.players.slice().sort((a, b) => b.pts - a.pts)[0];
    out.push({ tone: 'neutral', text: `${r.bench.points} points on your bench (${name(top.id)} ${top.pts}).${finished ? '' : ' Some may still come on as automatic substitutes if a starter doesn\'t play.'}` });
  }
  if (finished && Math.abs(r.site.diff) >= 3 && (r.site.startedNotYou.length || r.site.captain.id !== r.captain?.id)) {
    const changes = r.site.startedNotYou.map(name).join(', ');
    if (r.site.diff > 0) out.push({ tone: 'bad', text: `The site's lineup${changes ? ` (starting ${changes})` : ''}${r.site.captain.id !== r.captain?.id ? ` with ${name(r.site.captain.id)} as captain` : ''} would have scored ${fmt(r.site.diff)} more. Worth trusting the numbers on close calls.` });
    else out.push({ tone: 'good', text: `Your own lineup choices beat the site's by ${fmt(-r.site.diff)} points. Good instincts this week.` });
  } else if (finished && r.site.startedNotYou.length === 0 && r.site.captain.id === r.captain?.id) {
    out.push({ tone: 'neutral', text: 'You picked the same lineup and captain as the site, so any difference from expectations was luck.' });
  }

  // Transfers.
  for (const t of r.transfers) {
    const d = t.inPts - t.outPts;
    if (finished && Math.abs(d) >= 4) out.push({ tone: d > 0 ? 'good' : 'neutral', text: `Transfer ${name(t.out)} → ${name(t.in)}: ${name(t.in)} scored ${t.inPts}, ${name(t.out)} ${t.outPts} (${d > 0 ? '+' : ''}${d}). ${d > 0 ? 'Paid off this week.' : 'One week is too soon to judge: transfers are made for the next 6.'}` });
  }
  if (r.hitCost && finished) out.push({ tone: r.transferNet >= 0 ? 'good' : 'bad', text: `You took a −${r.hitCost} hit; this week the new players ${r.transferNet >= 0 ? 'covered it' : 'didn\'t cover it yet'}.` });
  return out;
}

/**
 * Bonus points before FPL confirms them: the top 3 in a match's bonus points
 * system (BPS) get 3, 2 and 1. Players level share the higher number, and the next
 * player down gets what's left (e.g. two level on top get 3 each, the next gets 1).
 * @param {{id, bps}[]} players  everyone who played in the match
 * @returns {Map<number, number>} id → provisional bonus
 */
export function provisionalBonus(players) {
  const sorted = players.filter((p) => p.bps != null).slice().sort((a, b) => b.bps - a.bps);
  const out = new Map();
  for (const p of sorted) {
    const ahead = sorted.filter((q) => q.bps > p.bps).length;
    const b = [3, 2, 1][ahead] ?? 0;
    if (b > 0) out.set(p.id, b);
  }
  return out;
}
