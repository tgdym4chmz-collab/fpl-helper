// Gets the plan to show. Normally that's the one saved with the data
// (data/plan.json). If you've changed something in this browser (transfers made,
// free transfers, team news, players you want), the same solver runs here instead,
// in the background, so the page never freezes.

import { mySquad } from './settings.js';
import { planKey, starToCover, carryOver } from './model/gameplan.js';

const KEY = 'fpl-helper-wishes';
export function loadWishes(gw) {
  try { const w = JSON.parse(localStorage.getItem(KEY) || '{}'); if (w.gw === gw) return { in: [], keep: [], avoid: [], chipAt: {}, ...w }; } catch { /* start again */ }
  return { gw, in: [], keep: [], avoid: [], chipAt: {} };
}
export const saveWishes = (w) => localStorage.setItem(KEY, JSON.stringify(w));

/** Turns one wish on or off. kind: 'in' (get), 'keep' or 'avoid' (never buy). Returns true if it's now on. */
export function toggleWish(gw, kind, id) {
  const w = loadWishes(gw);
  const on = !w[kind].includes(id);
  for (const k of ['in', 'keep', 'avoid']) w[k] = w[k].filter((x) => x !== id);
  if (on) w[kind].push(id);
  saveWishes(w);
  return on;
}

const cache = new Map(); // key → plan
let worker = null;
let running = null;
let lastPlan = null;

/** @returns {{ plan, busy, error, own }} own = worked out in this browser */
export function currentPlan(ctx) {
  const my = mySquad(ctx);
  const wishes = loadWishes(my.gw);
  const force = { in: wishes.in, keep: wishes.keep, avoid: wishes.avoid, chipAt: wishes.chipAt };
  const news = ctx.overrides?.players || {};
  // A chip you've told the site you've played. If the saved plan plays it anyway, nothing changes.
  const chip = my.settings.chip && my.settings.chip !== (ctx.savedPlan?.gw === my.gw && ctx.savedPlan.weeks[0].chip) ? my.settings.chip : null;
  const key = planKey({ gw: my.gw, squad: my.squad, bank: my.bank, ft: my.ft, sellPrices: my.sellPrices, updatedAt: ctx.meta.updatedAt, W: ctx.W, news, force }) + (chip || '');
  if (ctx.savedPlan?.key === key) return { plan: ctx.savedPlan, busy: false, own: false };
  if (cache.has(key)) return { ...cache.get(key), busy: false, own: true };
  if (running !== key) start(ctx, my, force, key, chip);
  return { plan: lastPlan || (ctx.savedPlan?.gw === my.gw ? ctx.savedPlan : null), busy: true, own: true };
}

const workerData = (ctx, my) => ({
  data: { bootstrap: ctx.bootstrap, fixtures: ctx.fixtures, recent: ctx.recent, lastSeason: ctx.lastSeason },
  squad: my.squad.map((p) => p.id), bank: my.bank, ft: my.ft, sellPrices: [...my.sellPrices], maxFt: my.maxFt, gw: my.gw, W: ctx.W,
});

const checks = new Map();
/** Scores any 15 players and finds the best swaps, over GW `gw` to `to`. Same answer for the same team. */
export function runCheck(ctx, ids, to) {
  const my = mySquad(ctx);
  const key = JSON.stringify([ctx.meta.updatedAt, [...ids].sort((a, b) => a - b), to, my.bank, [...my.sellPrices], ctx.overrides?.players]);
  if (!checks.has(key)) {
    checks.set(key, new Promise((resolve, reject) => {
      const w = new Worker(new URL('./solver-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { w.terminate(); if (e.data.check) resolve(e.data.check); else reject(new Error(e.data.error)); };
      w.onerror = () => { w.terminate(); reject(new Error("The planner couldn't run. Refresh the page to try again.")); };
      w.postMessage({ ...workerData(ctx, my), check: { ids, to } });
    }).catch((err) => { checks.delete(key); throw err; }));
  }
  return checks.get(key);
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
    ...workerData(ctx, my), chipsUsed: ctx.team.chips_used, cover: starToCover(ctx.rivals, my.squad, ctx.W),
    force: { ...carryOver(ctx.savedPlan, my.gw), ...force },
    chip,
  });
}
