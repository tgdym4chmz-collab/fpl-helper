// Starts the site: loads the data, keeps the header clock ticking and switches tabs.

import { loadAll } from './data.js';
import { ukDateTime, countdown, timeAgo, esc } from './format.js';
import { homeView } from './views/home.js';
import { squadView } from './views/squad.js';
import { fixturesView } from './views/fixtures.js';
import { lineupView } from './views/lineup.js';
import { transfersView } from './views/transfers.js';
import { chipsView } from './views/chips.js';
import { rivalsView } from './views/rivals.js';
import { playersView } from './views/players.js';
import { WEIGHTS } from '../config/weights.js';
import { buildModel, projectAll } from './model/xp.js';
import { loadOverrides, applyOverrides } from './overrides.js';
import { seasonLabel, seasonPhase, teamState } from './model/season.js';
import { matchesPlayed } from './model/discipline.js';
import { openProfile } from './views/profile.js';
import { seasonOverView, teamNotice, squadBuilderView } from './views/season.js';

const PROJECTION_GWS = 6; // how many gameweeks ahead to project

const views = {
  home: homeView,
  squad: squadView,
  fixtures: fixturesView,
  lineup: lineupView,
  transfers: transfersView,
  chips: chipsView,
  rivals: rivalsView,
  players: playersView,
};

let ctx = null;

function updateHeader() {
  const deadlineEl = document.getElementById('deadline');
  const updatedEl = document.getElementById('updated');
  const ev = ctx.nextEvent;
  if (ev) {
    const left = countdown(ev.deadline_time);
    deadlineEl.innerHTML = left
      ? `<b>GW${ev.id} deadline</b> in <b class="${new Date(ev.deadline_time) - Date.now() < 24 * 3600e3 ? 'urgent' : ''}">${left}</b> <span class="muted">(${ukDateTime(ev.deadline_time)})</span>`
      : `<b>GW${ev.id} deadline has passed</b> <span class="muted">— waiting for new data</span>`;
  } else {
    deadlineEl.textContent = ctx.phase === 'finished' ? `Season ${ctx.season} finished — see you next season` : 'No upcoming deadline';
  }
  const age = Date.now() - new Date(ctx.meta.updatedAt).getTime();
  updatedEl.innerHTML = `Data updated ${timeAgo(ctx.meta.updatedAt)}${age > 12 * 3600e3 ? ' <span class="badge warn">may be out of date</span>' : ''}`;
}

// When there's no live squad to advise on, some tabs show something else instead.
function special(tab) {
  if (ctx.phase === 'finished') return seasonOverView(ctx);
  if (teamState(ctx.meta, ctx.team) === 'ok' || tab === 'fixtures' || tab === 'players') return null;
  if (['home', 'squad', 'transfers', 'lineup'].includes(tab)) return teamNotice(ctx) + squadBuilderView(ctx);
  return teamNotice(ctx);
}

function render() {
  const tab = (location.hash || '#home').slice(1);
  const view = views[tab] || views.home;
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  const other = special(tab);
  if (other != null) { document.getElementById('view').innerHTML = other; return; }
  // A view is either a function that returns HTML, or { render, bind } when it has
  // controls (drop-downs, tick boxes) that need to react to clicks.
  const root = document.getElementById('view');
  const renderFn = typeof view === 'function' ? view : view.render;
  root.innerHTML = renderFn(ctx);
  if (view.bind) view.bind(root, ctx, render);
}

// Works out expected points for every player for the next few gameweeks, using
// your own team news (if you've entered any) in place of FPL's. Run again when
// you change that news.
function compute(c) {
  const from = c.nextEvent?.id ?? 38;
  c.overrides = loadOverrides(c.nextEvent?.id);
  c.bootstrap = { ...c.bootstrap, players: applyOverrides(c.originalPlayers, c.overrides) };
  c.playersById = new Map(c.bootstrap.players.map((p) => [p.id, p]));
  c.model = buildModel(c, WEIGHTS);
  c.projFrom = from;
  c.projTo = Math.min(from + PROJECTION_GWS - 1, 38);
  c.proj = projectAll(c.model, c.bootstrap.players, c.projFrom, c.projTo);
  delete c.chipProj; // worked out again when needed
  delete c._leagueCache;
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
    document.getElementById('view').innerHTML = `<section class="card"><h2>Something went wrong</h2><p>${esc(err.message)}</p></section>`;
    return;
  }
  updateHeader();
  setInterval(updateHeader, 30 * 1000);
  window.addEventListener('hashchange', render);
  // Tap any player's name (or shirt) to see their profile.
  const show = (e) => {
    const el = e.target.closest('[data-player]');
    if (!el || e.target.closest('[data-player] button:not([data-player])')) return;
    e.preventDefault();
    openProfile(ctx, Number(el.dataset.player));
  };
  document.getElementById('view').addEventListener('click', show);
  document.getElementById('view').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-player]')) show(e); });
  render();
}

start();
