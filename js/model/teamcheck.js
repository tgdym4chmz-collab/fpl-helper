// "Check a team": works out which players a screenshot shows, then scores the team and
// finds the changes that would improve it most.

import { lineupFor, freeHitSquad } from './gameplan.js';
import { solvePlan } from './solver.js';

export const SHAPE = { GKP: 2, DEF: 5, MID: 5, FWD: 3 };

/** Plain letters only, so "Ødegaard", "@degaard" and "Odegaard" all match. */
export function plain(s) {
  return String(s || '').replace(/@/g, 'o').replace(/0/g, 'o').replace(/[1|]/g, 'l').toLowerCase()
    .replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/đ/g, 'd').replace(/ł/g, 'l').replace(/ı/g, 'i')
    .normalize('NFD').replace(/[^a-z]/g, '');
}

/** How alike two words are, 0 to 1 (letters to change, compared with the length). */
export function alike(a, b) {
  if (!a || !b) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

/** Joins words that sit side by side into lines of text. */
function toLines(words) {
  const lines = [];
  for (const w of [...words].sort((a, b) => a.pass - b.pass || a.x0 - b.x0)) {
    if (w.h > 60 || !/[A-Za-z@]/.test(w.text)) continue;
    const l = lines.find((q) => q.pass === w.pass && Math.abs(q.y - w.y) < 0.6 * Math.max(q.h, w.h) && w.x0 - q.x1 < 0.8 * Math.max(q.h, w.h) && w.x0 - q.x1 > -8);
    if (l) { l.text += ` ${w.text}`; l.x1 = w.x1; l.h = Math.max(l.h, w.h); } else lines.push({ ...w });
  }
  return lines.map((l) => ({ ...l, x: (l.x0 + l.x1) / 2 }));
}

/**
 * Finds the squad in the words read from a screenshot of the FPL app or website.
 * The fixture under each name ("FUL (A)") says which club the player is at, so
 * players with the same name aren't mixed up.
 * @returns {{ starters: number[], bench: number[], found: number }}
 */
export function matchTeam(words, { players, teams, fixtures, gw }) {
  const short = new Map(teams.map((t) => [t.short_name, t.id]));
  const clubFor = new Map(); // "FUL-A" → the club playing away at Fulham
  for (const f of fixtures.filter((x) => x.event === gw)) {
    clubFor.set(`${f.team_h}-A`, f.team_a);
    clubFor.set(`${f.team_a}-H`, f.team_h);
  }
  const lines = toLines(words);
  const isFixture = (l) => {
    const m = /\b([A-Za-z0-9]{3})\s*[([{]?\s*([HA])\s*[)\]}]/.exec(l.text);
    const opp = m && [...short.keys()].find((k) => plain(k) === plain(m[1]));
    return opp ? clubFor.get(`${short.get(opp)}-${m[2]}`) ?? null : null;
  };
  const clubs = lines.map((l) => ({ ...l, club: isFixture(l) })).filter((l) => l.club);
  const pool = players.filter((p) => !p.removed).map((p) => ({ p, names: [...new Set([p.web_name, p.second_name, `${p.first_name} ${p.second_name}`].map(plain))].filter((n) => n.length > 1) }));

  const hits = [];
  for (const l of lines) {
    const text = plain(l.text);
    if (text.length < 3) continue;
    const under = clubs.filter((c) => c.y > l.y && c.y - l.y < 60 && Math.abs(c.x - l.x) < 45).sort((a, b) => a.y - b.y)[0];
    let best = null;
    for (const { p, names } of pool) {
      if (under && p.team !== under.club) continue;
      const s = Math.max(alike(text, names[0] || ''), ...names.slice(1).map((n) => alike(text, n) - 0.05));
      if (!best || s > best.s || (s === best.s && Number(p.selected_by_percent) > Number(best.p.selected_by_percent))) best = { p, s };
    }
    if (best && best.s >= (under ? 0.55 : 0.85)) hits.push({ id: best.p.id, position: best.p.position, s: best.s + (under ? 0.2 : 0), x: l.x, y: l.y });
  }
  // Best match first; one of each player, and no more than a squad can hold.
  const picked = [];
  const left = { ...SHAPE };
  for (const h of hits.sort((a, b) => b.s - a.s)) {
    if (picked.some((q) => q.id === h.id || (Math.abs(q.x - h.x) < 30 && Math.abs(q.y - h.y) < 30)) || !left[h.position]) continue;
    left[h.position] -= 1;
    picked.push(h);
  }
  // The bench is the bottom row.
  const low = Math.max(...picked.map((h) => h.y));
  const bench = picked.filter((h) => low - h.y < 30).sort((a, b) => a.x - b.x);
  const starters = picked.filter((h) => low - h.y >= 30).sort((a, b) => a.y - b.y || a.x - b.x);
  return { starters: starters.map((h) => h.id), bench: bench.map((h) => h.id), found: picked.length };
}

/** What still needs fixing before a team can be checked, or null if it's complete. */
export function teamProblem(squad) {
  const names = { GKP: 'goalkeeper', DEF: 'defender', MID: 'midfielder', FWD: 'forward' };
  const need = Object.entries(SHAPE).map(([pos, n]) => [pos, n - squad.filter((p) => p.position === pos).length]).filter(([, n]) => n);
  if (!need.length) return null;
  const say = (n, pos) => `${Math.abs(n)} ${names[pos]}${Math.abs(n) === 1 ? '' : 's'}`;
  const add = need.filter(([, n]) => n > 0).map(([pos, n]) => say(n, pos));
  const drop = need.filter(([, n]) => n < 0).map(([pos, n]) => say(n, pos));
  return [add.length ? `Add ${add.join(', ')}.` : '', drop.length ? `Remove ${drop.join(', ')}.` : ''].filter(Boolean).join(' ');
}

/** Points for a line-up exactly as picked. */
export const asPicked = (starters, captain, proj, gw) => starters.reduce((a, id) => a + (proj.get(id)?.gws[gw]?.xp ?? 0) * (id === captain ? 2 : 1), 0);

/** Projections where each player's score is their average over the next few gameweeks. */
export function averageWeek(proj, gws) {
  return new Map([...proj].map(([id, p]) => {
    const list = gws.map((g) => p.gws[g]).filter(Boolean);
    const xp = list.reduce((a, g) => a + g.xp, 0) / gws.length;
    return [id, { ...p, gws: { [gws[0]]: { xp, fixtures: xp > 0 ? list.find((g) => g.fixtures.length)?.fixtures ?? [] : [] } } }];
  }));
}

/**
 * @param {object} a { squad (15 players), mine, bank, sellPrices, players, proj, gw, W, rules }
 *   mine, bank, sellPrices: your real squad and money, which set what you can afford
 * @returns {{ lineup, best, swaps: [{ moves: [{out, in}], xp }] }}
 */
export function checkTeam(highs, { squad, mine, bank, sellPrices, players, proj, gw, W, rules }, opts = {}) {
  // Players you already own cost what you'd sell them for; anyone else costs full price.
  const cost = (p) => sellPrices.get(p.id) ?? p.now_cost;
  const budget = mine.reduce((a, p) => a + cost(p), 0) + bank;
  const spare = Math.max(0, budget - squad.reduce((a, p) => a + cost(p), 0));
  // Money is only an estimate, so no team you've already picked is called unaffordable.
  const priced = players.map((p) => (sellPrices.has(p.id) && !squad.some((q) => q.id === p.id) ? { ...p, now_cost: cost(p) } : p));
  const base = { players: priced, proj, rules: { ...rules, maxFt: 5 }, W: { ...W, savedTransferValue: 0, moveFriction: 0.05, solverDepth: 4 } };
  const lineup = lineupFor(squad, proj, gw, W);
  const swaps = [];
  let last = lineup.xp;
  for (const n of [1, 2, 3]) {
    const r = solvePlan(highs, { ...base, squad, bank: spare, ft: n, sellPrices: new Map(squad.map((p) => [p.id, cost(p)])), gws: [gw], maxHits: 0 }, opts);
    if (!r) break;
    const xp = lineupFor(r.steps[0].squad, proj, gw, W).xp;
    if (xp < last + 0.3) break; // not worth another change
    swaps.push({ moves: r.steps[0].moves.map((m) => ({ out: m.out.id, in: m.in.id })), xp });
    last = xp;
  }
  const top = freeHitSquad(highs, { ...base, squad: mine, bank, ft: 1, sellPrices, force: {}, W }, gw, opts);
  const best = top ? Math.max(last, lineupFor(top, proj, gw, W).xp) : last;
  return { lineup, best, swaps, spare };
}
