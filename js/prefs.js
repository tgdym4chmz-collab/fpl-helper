// Preferences that last across gameweeks (saved in this browser only).
//  mode: 'overall' (most points) or a mini-league id (league mode).

import { leagueSituation, adjustProjections } from './model/leaguemode.js';

const KEY = 'fpl-helper-prefs';

export function loadPrefs() {
  try { return { mode: 'overall', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { mode: 'overall' }; }
}

export function savePrefs(p) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

/** The league you're optimising for, if league mode is on and its data exists. */
export function activeLeague(ctx) {
  const { mode } = loadPrefs();
  if (mode === 'overall' || !ctx.rivals) return null;
  return ctx.rivals.leagues.find((l) => String(l.id) === String(mode)) || null;
}

/**
 * Projections to use for decisions: the plain ones, or league-adjusted ones.
 * Returns { proj, situation, league } (situation and league are null in overall mode).
 */
export function decisionProjections(ctx) {
  const league = activeLeague(ctx);
  if (!league) return { proj: ctx.proj, situation: null, league: null };
  const key = `${league.id}`;
  if (ctx._leagueCache?.key !== key) {
    const situation = leagueSituation({ league, managers: ctx.rivals.managers, W: ctx.W });
    ctx._leagueCache = { key, situation, proj: adjustProjections(ctx.proj, situation.factor) };
  }
  return { proj: ctx._leagueCache.proj, situation: ctx._leagueCache.situation, league };
}

/** The "Optimise for" drop-down, shown on the Lineup and Transfers tabs. */
export function modeControl(ctx) {
  if (!ctx.rivals?.leagues?.length) return '';
  const { mode } = loadPrefs();
  const opts = [`<option value="overall" ${mode === 'overall' ? 'selected' : ''}>Most points (overall rank)</option>`]
    .concat(ctx.rivals.leagues.map((l) => `<option value="${l.id}" ${String(mode) === String(l.id) ? 'selected' : ''}>League mode: ${l.name.trim()}</option>`));
  return `<div class="controls"><label>Optimise for <select data-ctl="mode">${opts.join('')}</select></label></div>`;
}

export function bindModeControl(root, rerender) {
  root.querySelector('[data-ctl="mode"]')?.addEventListener('change', (e) => {
    savePrefs({ ...loadPrefs(), mode: e.target.value });
    rerender();
  });
}

/** A one-line explanation of what league mode is doing. */
export function modeNote(ctx) {
  const { situation, league } = decisionProjections(ctx);
  if (!situation) return '';
  const name = league.name.trim();
  const text = situation.leading
    ? `You lead ${name} by ${situation.leadOverSecond ?? 0} pts. Advice leans slightly towards players your rivals own (and captain), so they can't gain on you when those players score.`
    : `You're ${situation.rank}${situation.rank === 2 ? 'nd' : situation.rank === 3 ? 'rd' : 'th'} in ${name}, ${situation.gapToFirst} pts behind. Advice leans slightly towards differentials (players your rivals don't own), because you need those to score to catch up.`;
  return `<p class="mode-note">🏆 <b>League mode.</b> ${text} The lean is small (${Math.round(ctx.W.leagueModeWeight * 100)}% at most), so it only changes close calls.</p>`;
}
