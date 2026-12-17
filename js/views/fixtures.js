// The "Fixtures" tab: a colour-coded difficulty grid for every team.

import { esc } from '../format.js';
import { fixtureTable, blankDoubleSummary, unscheduled } from '../model/fixtures.js';

// What the user has picked on this tab (remembered while the page is open).
const state = { horizon: 6, sort: 'ease', mine: false };

function cell(ctx, slot) {
  if (!slot.matches.length) return `<td class="fx-cell"><span class="fx fx-blank" title="GW${slot.gw}: no match (blank)">BLANK</span></td>`;
  const chips = slot.matches
    .map((m) => {
      const opp = ctx.teamsById.get(m.opponent)?.short_name || '?';
      return `<span class="fx fdr-${m.difficulty}" title="GW${slot.gw}: ${opp} ${m.home ? 'home' : 'away'}, difficulty ${m.difficulty}">${m.home ? opp.toUpperCase() : opp.toLowerCase()}</span>`;
    })
    .join('');
  return `<td class="fx-cell ${slot.matches.length > 1 ? 'is-double' : ''}">${chips}</td>`;
}

function myPlayersByTeam(ctx) {
  const counts = new Map();
  for (const pk of ctx.team?.picks || []) {
    const p = ctx.playersById.get(pk.element);
    if (p) counts.set(p.team, (counts.get(p.team) || 0) + 1);
  }
  return counts;
}

function summaryText(ctx, from, to) {
  const summary = blankDoubleSummary(ctx.fixtures, ctx.bootstrap.teams.map((t) => t.id), from, to);
  const name = (id) => ctx.teamsById.get(id)?.short_name || '?';
  const lines = summary
    .filter((s) => s.blank.length || s.double.length)
    .map((s) => {
      const parts = [];
      if (s.double.length) parts.push(`<b>double</b> for ${s.double.map(name).join(', ')}`);
      if (s.blank.length) parts.push(`<b>blank</b> for ${s.blank.map(name).join(', ')}`);
      return `<li>GW${s.gw}: ${parts.join('; ')}</li>`;
    });
  const pending = unscheduled(ctx.fixtures);
  const pendingText = pending.length
    ? `<p class="small">${pending.length} postponed match${pending.length > 1 ? 'es are' : ' is'} still to be rescheduled: ${pending.map((f) => `${name(f.team_h)} v ${name(f.team_a)}`).join(', ')}. When they get a new date, they usually create a double gameweek.</p>`
    : '';
  const main = lines.length
    ? `<ul class="small">${lines.join('')}</ul>`
    : `<p class="small">No blank or double gameweeks in GW${from}–${to}. Every team plays once each week.</p>`;
  return main + pendingText;
}

function render(ctx) {
  const from = ctx.nextEvent?.id ?? 38;
  const to = Math.min(from + state.horizon - 1, 38);
  const mine = myPlayersByTeam(ctx);
  let rows = fixtureTable(ctx.fixtures, ctx.bootstrap.teams, from, to);
  if (state.sort === 'name') rows.sort((a, b) => a.team.name.localeCompare(b.team.name));
  if (state.mine) rows = rows.filter((r) => mine.has(r.team.id));

  const gwHeads = [];
  for (let gw = from; gw <= to; gw++) gwHeads.push(`<th>GW${gw}</th>`);

  const body = rows
    .map((r, i) => {
      const owned = mine.get(r.team.id);
      return `<tr class="${owned ? 'owned' : ''}">
        <th scope="row" class="team-col">
          <span class="rank">${state.sort === 'ease' ? i + 1 : ''}</span>
          <span title="${esc(r.team.name)}">${esc(r.team.short_name)}</span>
          ${owned ? `<span class="owned-count" title="You own ${owned} player${owned > 1 ? 's' : ''} from ${esc(r.team.name)}">${owned}</span>` : ''}
        </th>
        ${r.run.map((slot) => cell(ctx, slot)).join('')}
        <td class="ease" title="Average difficulty ${r.avgDifficulty?.toFixed(2) ?? '–'} over ${r.matches} matches">${r.ease}</td>
      </tr>`;
    })
    .join('');

  return `
    <section class="card">
      <h2>Fixture difficulty: GW${from}–${to}</h2>
      <div class="controls">
        <label>Gameweeks
          <select data-ctl="horizon">
            ${[3, 6, 8].map((n) => `<option value="${n}" ${state.horizon === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </label>
        <label>Sort
          <select data-ctl="sort">
            <option value="ease" ${state.sort === 'ease' ? 'selected' : ''}>Easiest run first</option>
            <option value="name" ${state.sort === 'name' ? 'selected' : ''}>Team name</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" data-ctl="mine" ${state.mine ? 'checked' : ''}> Only my teams</label>
      </div>
      <div class="grid-wrap">
        <table class="fx-grid">
          <thead><tr><th class="team-col">Team</th>${gwHeads.join('')}<th title="Ease score: higher means easier. Each match scores 6 minus its difficulty; a double counts both matches and a blank scores 0.">Ease</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <p class="legend">Colours: <span class="fx fdr-1">1</span><span class="fx fdr-2">2</span><span class="fx fdr-3">3</span><span class="fx fdr-4">4</span><span class="fx fdr-5">5</span> (easy → hard). CAPITALS = home, lower case = away. Rows shaded purple are teams you own players from, and the number is how many.</p>
    </section>
    <section class="card">
      <h2>Blank and double gameweeks</h2>
      ${summaryText(ctx, from, Math.min(from + 7, 38))}
      <p class="muted small">Difficulty ratings are FPL's own. Stage 3 adds the points model, which uses each team's real attacking and defensive numbers.</p>
    </section>`;
}

function bind(root, ctx, rerender) {
  root.querySelectorAll('[data-ctl]').forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.dataset.ctl;
      state[key] = el.type === 'checkbox' ? el.checked : key === 'horizon' ? Number(el.value) : el.value;
      rerender();
    });
  });
}

export const fixturesView = { render, bind };
