import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLineup, pickCaptains, formations } from '../js/model/lineup.js';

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

test('captain is the highest scorer, unless he might not play', () => {
  const r = pickLineup(squad());
  let c = pickCaptains(r.starters, 1.5);
  assert.equal(c.captain.id, 13);
  assert.equal(c.vice.id, 8);
  // Striker now 50% to play: 7 × 0.5^1.5 ≈ 2.5, so the midfielder becomes captain.
  c = pickCaptains(pickLineup(squad({ 13: { pPlay: 0.5 } })).starters, 1.5);
  assert.equal(c.captain.id, 8);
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
