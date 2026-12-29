import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLineup, pickCaptains, formations, subsValue } from '../js/model/lineup.js';

const P = (id, position, xp, pPlay = 1) => ({ id, position, xp, pPlay });

// A normal 15-player squad: 2 GK, 5 DEF, 5 MID, 3 FWD.
function squad(overrides = {}) {
  const s = [
    P(1, 'GKP', 4), P(2, 'GKP', 3),
    P(3, 'DEF', 5), P(4, 'DEF', 4.5), P(5, 'DEF', 4), P(6, 'DEF', 3), P(7, 'DEF', 1),
    P(8, 'MID', 6), P(9, 'MID', 5.5), P(10, 'MID', 5), P(11, 'MID', 3.5), P(12, 'MID', 2),
    P(13, 'FWD', 7), P(14, 'FWD', 4.2), P(15, 'FWD', 0.5),
  ];
  return s.map((p) => ({ ...p, ...(overrides[p.id] || {}) }));
}

test('there are 8 legal formations (including 5-2-3)', () => {
  assert.equal(formations().length, 8);
  for (const f of formations()) assert.equal(f.GKP + f.DEF + f.MID + f.FWD, 11);
});

test('picks the 11 best players that make a legal formation', () => {
  const r = pickLineup(squad());
  const ids = r.starters.map((p) => p.id).sort((a, b) => a - b);
  assert.deepEqual(ids, [1, 3, 4, 5, 6, 8, 9, 10, 11, 13, 14]);
  assert.equal(r.formation, '4-4-2');
  assert.equal(r.starters.length, 11);
});

test('always starts at least 3 defenders, even if they score badly', () => {
  const r = pickLineup(squad({ 3: { xp: 0.1 }, 4: { xp: 0.1 }, 5: { xp: 0.1 }, 6: { xp: 0.1 }, 7: { xp: 0.1 } }));
  assert.equal(r.starters.filter((p) => p.position === 'DEF').length, 3);
});

test('bench: backup keeper first, then outfield players best first', () => {
  const r = pickLineup(squad());
  assert.deepEqual(r.bench.map((p) => p.id), [2, 12, 7, 15]);
});

test('starts the better goalkeeper', () => {
  const r = pickLineup(squad({ 2: { xp: 6 } }));
  assert.ok(r.starters.some((p) => p.id === 2));
  assert.equal(r.bench[0].id, 1);
});

test('captain: most expected points, and the vice covers a captain who might miss out', () => {
  const c = pickCaptains(pickLineup(squad()).starters);
  assert.equal(c.captain.id, 13);
  assert.equal(c.vice.id, 8);
  // Two players on the same points: the doubtful one scores more when playing, and the vice covers the rest.
  const pair = [{ id: 1, position: 'MID', xp: 5, pPlay: 1 }, { id: 2, position: 'FWD', xp: 5, pPlay: 0.6 }, { id: 3, position: 'MID', xp: 4, pPlay: 1 }];
  assert.equal(pickCaptains(pair).captain.id, 2);
  // But a much lower scorer is never picked just for being a doubt.
  assert.equal(pickCaptains([pair[0], { ...pair[1], xp: 2, pPlay: 0.2 }, pair[2]]).captain.id, 1);
});

test('automatic subs: worth the first sub times the chance someone is missing', () => {
  const xi = [{ id: 0, position: 'GKP', xp: 4, pPlay: 1 }, ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1, position: 'MID', xp: 4, pPlay: i ? 1 : 0.5 }))];
  const bench = [{ id: 20, position: 'GKP', xp: 3, pPlay: 1 }, { id: 21, position: 'DEF', xp: 4, pPlay: 1 }, { id: 22, position: 'DEF', xp: 3, pPlay: 1 }];
  assert.ok(Math.abs(subsValue(xi, bench) - 0.5 * 4) < 1e-9);
  // Two doubts: the first sub fills one gap, the second sub is needed only if both are missing.
  xi[2].pPlay = 0.5;
  assert.ok(Math.abs(subsValue(xi, bench) - (0.75 * 4 + 0.25 * 3)) < 1e-9);
  // If the first sub never plays, the next one comes on instead.
  assert.ok(Math.abs(subsValue([xi[0], { ...xi[1], pPlay: 0 }], [{ ...bench[1], xp: 0, pPlay: 0 }, bench[2]]) - 3) < 1e-9);
});

test('a rotation risk can start ahead of a slightly better but certain player, because the sub covers', () => {
  // Same position, similar points: the certain player is worth more on the bench as cover.
  const s = squad().map((p) => ({ ...p }));
  const defs = s.filter((p) => p.position === 'DEF').sort((a, b) => b.xp - a.xp);
  const mids = s.filter((p) => p.position === 'MID'); const fwds = s.filter((p) => p.position === 'FWD');
  for (const p of [...mids, ...fwds]) p.xp = 6;
  defs.forEach((d, i) => { d.xp = [5, 5, 3.0, 2.9, 0][i]; d.pPlay = [1, 1, 1, 0.5, 1][i]; });
  mids[4].xp = 0; fwds[2].xp = 6;
  const r = pickLineup(s);
  assert.ok(r.starters.some((p) => p.id === defs[3].id));
});

import { swapLineup } from '../js/model/lineup.js';
test('swapLineup checks the formation and works out the new total', () => {
  const mk = (id, position, xp) => ({ id, position, xp });
  const lineup = {
    starters: [mk(1, 'GKP', 4), mk(2, 'DEF', 5), mk(3, 'DEF', 5), mk(4, 'DEF', 5), mk(5, 'DEF', 5), mk(6, 'MID', 5), mk(7, 'MID', 5), mk(8, 'MID', 5), mk(9, 'MID', 5), mk(10, 'FWD', 4), mk(11, 'FWD', 4)],
    bench: [mk(12, 'GKP', 3), mk(13, 'MID', 4.5), mk(14, 'DEF', 3), mk(15, 'FWD', 3)],
  };
  const ok = swapLineup(lineup, 13, 11);
  assert.equal(ok.ok, true);
  assert.equal(ok.formation, '4-5-1');
  assert.equal(ok.total, 52.5);
  assert.ok(ok.bench.some((p) => p.id === 11));
  assert.match(swapLineup(lineup, 13, 10).ok ? '' : 'x', /^$/); // the other forward is fine too
  const noFwd = swapLineup({ ...lineup, starters: lineup.starters.filter((p) => p.id !== 11).concat(mk(16, 'MID', 1)) }, 13, 10);
  assert.match(noFwd.reason, /at least 1 forward/);
  assert.match(swapLineup(lineup, 12, 2).reason, /goalkeeper/);
});
