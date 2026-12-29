// Starts the site: loads the data, keeps the deadline clock ticking and switches tabs.

import { loadAll } from './data.js';
import { ukDateTime, countdown, timeAgo, esc } from './format.js';
import { teamView } from './views/team.js';
import { plannerView } from './views/planner.js';
import { playersView } from './views/players.js';
import { leaguesView } from './views/leagues.js';
import { checkView } from './views/check.js';
import { WEIGHTS } from '../config/weights.js';
import { buildModel, projectAll } from './model/xp.js';
import { loadOverrides, applyOverrides } from './overrides.js';
import { seasonLabel, seasonPhase, teamState } from './model/season.js';
import { matchesPlayed } from './model/discipline.js';
import { openProfile } from './views/profile.js';
import { saveSettings } from './settings.js';
import { seasonOverView, teamNotice, squadBuilderView } from './views/season.js';

const views = { team: teamView, planner: plannerView, players: playersView, leagues: leaguesView, check: checkView };
// Addresses from the old version of the site still work.
const OLD = { home: 'team', squad: 'team', lineup: 'team', transfers: 'planner', chips: 'planner', fixtures: 'players', rivals: 'leagues' };

let ctx = null;

function updateHeader() {
  const el = document.getElementById('deadline');
  const ev = ctx.nextEvent;
  if (ev) {
    const left = countdown(ev.deadline_time);
    const soon = new Date(ev.deadline_time) - Date.now() < 24 * 3600e3;
    el.innerHTML = left ? `GW${ev.id} deadline <b class="${soon ? 'urgent' : ''}">${left}</b><small>${ukDateTime(ev.deadline_time)}</small>` : `GW${ev.id} deadline <b>passed</b>`;
  } else el.textContent = ctx.phase === 'finished' ? `Season ${ctx.season} finished` : 'No deadline yet';
  const old = Date.now() - new Date(ctx.meta.updatedAt).getTime() > 12 * 3600e3;
  document.getElementById('updated').innerHTML = `${old ? '<b class="neg">Data may be out of date.</b> ' : ''}Data updated ${timeAgo(ctx.meta.updatedAt)}.`;
}

// When there's no live squad to advise on, show what to do instead.
function special(tab) {
  if (ctx.phase === 'finished') return seasonOverView(ctx);
  if (tab === 'players' || (teamState(ctx.meta, ctx.team) === 'ok' && ctx.nextEvent)) return null;
  return teamNotice(ctx) + (tab === 'team' ? squadBuilderView(ctx) : '');
}

// Opening a link made by "Copy to another device" brings those settings here.
function importFromLink() {
  const m = location.hash.match(/^#import=(.+)$/);
  if (!m) return;
  try {
    const s = JSON.parse(atob(decodeURIComponent(m[1])));
    if (s.gw !== ctx.nextEvent?.id) alert(`That link was for GW${s.gw}, but the next deadline is GW${ctx.nextEvent?.id}, so it wasn't used.`);
    else if (confirm(`Use the ${s.made?.length || 0} transfer(s) and corrections from that link on this device?`)) saveSettings(s);
  } catch { alert("That link didn't work. Try copying it again."); }
  history.replaceState(null, '', `${location.pathname}#team`);
}

function render() {
  const hash = (location.hash || '#team').slice(1);
  const tab = views[hash] ? hash : OLD[hash] || 'team';
  document.querySelectorAll('.tabs a').forEach((a) => (a.dataset.tab === (tab === 'check' ? 'team' : tab) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const root = document.getElementById('view');
  root.dataset.tab = tab;
  const other = special(tab);
  if (other != null) { root.innerHTML = other; return; }
  try {
    root.innerHTML = views[tab].render(ctx);
    views[tab].bind?.(root, ctx, render);
  } catch (err) {
    console.error(err);
    root.innerHTML = `<section class="card"><h2>This page couldn't be shown</h2><p>${esc(err.message)}</p></section>`;
  }
}

// Works out expected points for every player for the next six gameweeks, using
// your own team news (if you've entered any) in place of FPL's.
function compute(c) {
  c.overrides = loadOverrides(c.nextEvent?.id);
  c.bootstrap = { ...c.bootstrap, players: applyOverrides(c.originalPlayers, c.overrides) };
  c.playersById = new Map(c.bootstrap.players.map((p) => [p.id, p]));
  c.model = buildModel(c, WEIGHTS);
  c.projFrom = c.nextEvent?.id ?? 38;
  c.projTo = Math.min(c.projFrom + WEIGHTS.decisionHorizon - 1, 38);
  c.proj = projectAll(c.model, c.bootstrap.players, c.projFrom, c.projTo);
}

async function start() {
  try {
    ctx = await loadAll();
    ctx.W = WEIGHTS;
    ctx.season = seasonLabel(ctx.bootstrap.events);
    ctx.phase = seasonPhase(ctx.bootstrap.events);
    ctx.originalPlayers = ctx.bootstrap.players;
    ctx.played = matchesPlayed(ctx.fixtures || []);
    ctx.recompute = () => compute(ctx);
    compute(ctx);
  } catch (err) {
    document.getElementById('deadline').textContent = 'Could not load data';
    document.getElementById('view').innerHTML = `<section class="card"><h2>Something went wrong</h2><p>${esc(err.message)}</p><p>Refresh the page to try again.</p></section>`;
    return;
  }
  updateHeader();
  setInterval(updateHeader, 30 * 1000);
  importFromLink();
  window.addEventListener('fpl:rerender', () => { const y = window.scrollY; render(); window.scrollTo(0, y); });
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  // Tap any player's name or shirt to see their profile.
  document.getElementById('view').addEventListener('click', (e) => {
    const el = e.target.closest('[data-player]');
    if (el) openProfile(ctx, Number(el.dataset.player));
  });
  render();
}

start();
