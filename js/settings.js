// Your corrections (free transfers, bank, selling prices, transfers already made).
// They're saved in this browser only (localStorage), never in the repo, and
// only apply to the gameweek you set them for: they reset after the deadline.

import { estimateFreeTransfers, squadPrices, realSquad } from './model/estimates.js';

const KEY = 'fpl-helper-settings';

export function loadSettings(gw) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (s.gw === gw) return s;
  } catch { /* ignore broken settings */ }
  return { gw, made: [], sell: {} };
}

export function saveSettings(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSettings() {
  localStorage.removeItem(KEY);
}

/**
 * Your squad as it stands for the next deadline: the public picks, plus any
 * transfers you've told the site you've already made, plus your corrections.
 */
export function mySquad(ctx) {
  const gw = ctx.nextEvent?.id;
  const s = loadSettings(gw);
  const t = ctx.team;
  const maxFt = 1 + (ctx.bootstrap.rules.max_extra_free_transfers ?? 4);
  const ftEst = estimateFreeTransfers(t.history, t.chips_used, maxFt, ctx.W.hitCost);
  const real = realSquad(t); // not a Free Hit team
  const prices = squadPrices(real.picks, t.transfers, t.chips_used, ctx.playersById);
  const bankEst = real.bank;

  let picks = real.picks.map((pk) => ({ ...pk }));
  let bank = s.bank ?? bankEst;
  const sellPrices = new Map([...prices].map(([id, v]) => [id, s.sell?.[id] ?? v.sell]));
  const made = [];
  for (const m of s.made || []) {
    const slot = picks.find((pk) => pk.element === m.out);
    const inP = ctx.playersById.get(m.in);
    if (!slot || !inP || picks.some((pk) => pk.element === m.in)) continue;
    if (s.bank == null) bank += (sellPrices.get(m.out) ?? 0) - inP.now_cost;
    slot.element = m.in;
    slot.is_captain = false;
    slot.is_vice_captain = false;
    sellPrices.set(m.in, inP.now_cost);
    made.push(m);
  }
  const ftBefore = s.ft ?? ftEst.ft;
  const ft = Math.max(0, ftBefore - made.length);
  return {
    gw, settings: s, picks, bank, bankEst, ft, ftBefore, ftEst, maxFt, sellPrices, prices, made,
    squad: picks.map((pk) => ctx.playersById.get(pk.element)),
  };
}
