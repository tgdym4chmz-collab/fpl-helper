// Gets the plan to show. Normally that's the one saved with the data
// (data/plan.json). If you've changed something in this browser (transfers made,
// free transfers, team news, players you want), the same solver runs here instead,
// in the background, so the page never freezes.

import { mySquad } from './settings.js';
import { planKey, starToCover } from './model/gameplan.js';

const KEY = 'fpl-helper-wishes';
export function loadWishes(gw) {
  try { const w = JSON.parse(localStorage.getItem(KEY) || '{}'); if (w.gw === gw) return { in: [], keep: [], avoid: [], ...w }; } catch { /* start again */ }
  return { gw, in: [], keep: [], avoid: [] };
}
export const saveWishes = (w) => localStorage.setItem(KEY, JSON.stringify(w));

const cache = new Map(); // key → plan
let worker = null;
let running = null;
let lastPlan = null;

/** @returns {{ plan, busy, error, own }} own = worked out in this browser */
export function currentPlan(ctx) {
  const my = mySquad(ctx);
  const wishes = loadWishes(my.gw);
  const force = { in: wishes.in, keep: wishes.keep, avoid: wishes.avoid };
  const news = ctx.overrides?.players || {};
  // A chip you've told the site you've played. If the saved plan plays it anyway, nothing changes.
  const chip = my.settings.chip && my.settings.chip !== (ctx.savedPlan?.gw === my.gw && ctx.savedPlan.weeks[0].chip) ? my.settings.chip : null;
  const key = planKey({ gw: my.gw, squad: my.squad, bank: my.bank, ft: my.ft, sellPrices: my.sellPrices, updatedAt: ctx.meta.updatedAt, W: ctx.W, news, force }) + (chip || '');
  if (ctx.savedPlan?.key === key) return { plan: ctx.savedPlan, busy: false, own: false };
  if (cache.has(key)) return { ...cache.get(key), busy: false, own: true };
  if (running !== key) start(ctx, my, force, key, chip);
  return { plan: lastPlan || (ctx.savedPlan?.gw === my.gw ? ctx.savedPlan : null), busy: true, own: true };
}

function start(ctx, my, force, key, chip) {
  running = key;
  worker?.terminate();
  const done = (result) => {
    if (running !== key) return;
    running = null;
    cache.set(key, result);
    if (result.plan) lastPlan = result.plan;
    window.dispatchEvent(new Event('fpl:rerender'));
  };
  try {
    worker = new Worker(new URL('./solver-worker.js', import.meta.url), { type: 'module' });
  } catch { done({ plan: null, error: "This browser can't run the planner. Try a newer one." }); return; }
  worker.onmessage = (e) => done(e.data);
  worker.onerror = () => done({ plan: null, error: "The planner couldn't run. Refresh the page to try again." });
  worker.postMessage({
    data: { bootstrap: ctx.bootstrap, fixtures: ctx.fixtures, recent: ctx.recent, lastSeason: ctx.lastSeason },
    squad: my.squad.map((p) => p.id), bank: my.bank, ft: my.ft, sellPrices: [...my.sellPrices], maxFt: my.maxFt,
    gw: my.gw, chipsUsed: ctx.team.chips_used, W: ctx.W, cover: starToCover(ctx.rivals, my.squad, ctx.W),
    force: { ...force, prefer: ctx.savedPlan?.gw === my.gw ? ctx.savedPlan.weeks.flatMap((w) => w.moves.map((m) => m.in)) : [] },
    chip,
  });
}
