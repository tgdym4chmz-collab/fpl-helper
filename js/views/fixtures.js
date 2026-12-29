// "Fixtures" on the Players tab: a colour-coded fixture planner for every team, up to the
// end of the season, rated by FPL's difficulty or by the points model.

import { esc } from '../format.js';
import { realSquad } from '../model/estimates.js';
import { blankDoubleSummary, unscheduled, outlookTable, goalsBand, cleanSheetBand } from '../model/fixtures.js';

// What the user has picked on this tab (remembered while the page is open).
const state = { horizon: 6, sort: 'ease', mine: false, rate: 'attack' };

const RATINGS = {
  fdr: { label: 'FPL difficulty', column: 'Ease', band: (m) => m.difficulty, total: (r) => r.ease, fmt: (v) => v,
    help: 'Ease score: higher means easier. Each match scores 6 minus its difficulty; a double counts both matches and a blank scores 0.' },
  attack: { label: 'For attackers (goals)', column: 'Goals', band: (m) => goalsBand(m.goalsFor), total: (r) => r.goals, fmt: (v) => v.toFixed(1),
    help: 'Goals the team is expected to score over these gameweeks. Good for choosing midfielders and forwards.' },
  defence: { label: 'For defenders (clean sheets)', column: 'CS', band: (m) => cleanSheetBand(m.cleanSheet), total: (r) => r.cleanSheets, fmt: (v) => v.toFixed(1),
    help: 'Clean sheets the team is expected to keep over these gameweeks. Good for choosing goalkeepers and defenders.' },
};

function cell(ctx, slot) {
  if (!slot.matches.length) return `<td class="fx-cell"><span class="fx fx-blank" title="GW${slot.gw}: no match (blank)">BLANK</span></td>`;
  const R = RATINGS[state.rate];
  const chips = slot.matches
    .map((m) => {
      const opp = ctx.teamsById.get(m.opponent)?.short_name || '?';
      const title = `GW${slot.gw}: ${opp} ${m.home ? 'home' : 'away'}. FPL difficulty ${m.difficulty}. Expected goals ${m.goalsFor.toFixed(1)}–${m.goalsAgainst.toFixed(1)}, clean sheet ${Math.round(m.cleanSheet * 100)}%`;
      return `<span class="fx fdr-${R.band(m)}" title="${title}">${m.home ? opp.toUpperCase() : opp.toLowerCase()}</span>`;
    })
    .join('');
  return `<td class="fx-cell ${slot.matches.length > 1 ? 'is-double' : ''}">${chips}</td>`;
}

function myPlayersByTeam(ctx) {
  const counts = new Map();
  for (const pk of realSquad(ctx.team).picks) {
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
    : `<p class="small">No double or blank gameweeks announced yet.</p>`;
  return main + pendingText;
}

function render(ctx) {
  const from = ctx.nextEvent?.id ?? 38;
  const to = Math.min(from + state.horizon - 1, 38);
  const mine = myPlayersByTeam(ctx);
  const R = RATINGS[state.rate];
  let rows = outlookTable(ctx.model, ctx.fixtures, ctx.bootstrap.teams, from, to);
  if (state.sort === 'ease') rows.sort((a, b) => R.total(b) - R.total(a));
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
        <td class="ease" title="${r.matches} matches. Average FPL difficulty ${r.avgDifficulty?.toFixed(2) ?? '–'}">${R.fmt(R.total(r))}</td>
      </tr>`;
    })
    .join('');

  const sel = (key, opts) => `<select data-ctl="${key}" aria-label="${key}">${opts.map(([v, l]) => `<option value="${v}" ${String(state[key]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<section class="card">
      <div class="filters">
        ${sel('rate', [['attack', 'Best for attackers'], ['defence', 'Best for defenders'], ['fdr', 'FPL difficulty']])}
        ${sel('horizon', [[3, 'Next 3'], [6, 'Next 6'], [10, 'Next 10'], [38, 'Rest of season']])}
        <label class="check"><input type="checkbox" data-ctl="mine" ${state.mine ? 'checked' : ''}> Only clubs I own</label>
      </div>
      <div class="scroll"><table class="fx-grid">
        <thead><tr><th class="team-col">Club</th>${gwHeads.join('')}<th>${R.column}</th></tr></thead><tbody>${body}</tbody></table></div>
      <p class="muted small">Green is good, red is bad. CAPITALS = home. ${R.help}</p>
      ${summaryText(ctx, from, 38)}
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
