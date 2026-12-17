// The "Chips" tab: which chips you have left, and the best gameweek for each.

import { esc, price, ukDateTime, countdown } from '../format.js';
import { chipStatus, seasonChipPlan, CHIP_LABELS } from '../model/chips.js';
import { projectAll } from '../model/xp.js';
import { blankDoubleSummary, unscheduled } from '../model/fixtures.js';
import { mySquad } from '../settings.js';

const CHIP_WHAT = {
  wildcard: 'Unlimited free transfers for one gameweek. The new team stays.',
  freehit: 'Unlimited free transfers for one gameweek. Your team goes back to normal the week after.',
  bboost: 'Your 4 bench players score points too, for one gameweek.',
  '3xc': 'Your captain scores triple instead of double, for one gameweek.',
};

// Projections for every gameweek left in the season (the other tabs only need 6).
// Cached, so it's only worked out once per page load.
export function chipProjection(ctx) {
  if (!ctx.chipProj) {
    const from = ctx.projFrom;
    const to = 38;
    ctx.chipProj = { from, to, proj: projectAll(ctx.model, ctx.bootstrap.players, from, to) };
  }
  return ctx.chipProj;
}

function reasonFor(ctx, p, values, hold) {
  const name = p.chip.name;
  const short = (id) => esc(ctx.playersById.get(id)?.web_name);
  if (p.hold) {
    const inView = Object.entries(values).filter(([gw, v]) => v[name] && Number(gw) >= p.chip.start_event && Number(gw) <= p.chip.stop_event);
    const best = inView.sort((a, b) => b[1][name].value - a[1][name].value)[0];
    const bestText = best ? `The best week so far is GW${best[0]} (+${best[1][name].value.toFixed(1)} pts)` : 'Its window starts later';
    return `${bestText}, less than the ~${hold[name].toFixed(0)} pts it's likely to be worth in a double or blank gameweek that hasn't been announced yet. Hold it.`;
  }
  if (p.gw == null) return 'Nothing to gain in the gameweeks we can see.';
  const v = values[p.gw][name];
  if (name === 'bboost') return `Your bench is projected ${v.value.toFixed(1)} pts: ${v.detail.bench.map((b) => short(b.id)).join(', ')}.`;
  if (name === '3xc') return `Captain ${short(v.detail.captain.id)} is projected ${v.value.toFixed(1)} pts, so the chip adds that again.`;
  if (name === 'freehit') return `A Free Hit team would score about ${v.value.toFixed(1)} pts more than your own squad that week. Of the weeks left, that's where your squad is weakest compared with the best possible team.`;
  if (name === 'wildcard') return `Rebuilding for GW${p.gw}–${p.gw + 5} gains about ${v.value.toFixed(1)} pts over those weeks.`;
  return '';
}

function freeHitTeam(ctx, team, gw, proj) {
  if (!team) return '';
  const row = (p) => {
    const xp = proj.get(p.id)?.gws[gw]?.xp ?? 0;
    return `<tr><td><span class="pos pos-${p.position}">${p.position}</span> ${esc(p.web_name)} <span class="muted">${esc(ctx.teamsById.get(p.team)?.short_name)}</span></td><td class="num">${price(p.now_cost)}</td><td class="num">${xp.toFixed(1)}</td></tr>`;
  };
  return `<details><summary>Suggested Free Hit team for GW${gw} (${team.formation}, ${price(team.cost)})</summary>
    <div class="grid-wrap"><table class="mini wide"><thead><tr><th>Player</th><th class="num">Price</th><th class="num">xP</th></tr></thead>
    <tbody>${team.xi.map(row).join('')}<tr><td colspan="3" class="muted small">Bench</td></tr>${team.bench.map(row).join('')}</tbody></table></div>
    <p class="muted small">A starting point: check the latest team news before the deadline. The Transfers tab's search will give the same kind of picks.</p></details>`;
}

// A one-screen map of the rest of the season: each chip's window, how much it's
// worth each week (darker = more), and where it's planned.
function seasonTimeline(ctx, left, plan, values, gws, bd, holdAfter) {
  if (!left.length) return '';
  const planned = new Map(plan.filter((p) => p.gw).map((p) => [p.chip.id, p.gw]));
  const marks = bd.map((b) => (b.double.length ? '<span class="tl-d" title="Double gameweek">D</span>' : b.blank.length ? '<span class="tl-b" title="Blank gameweek">B</span>' : ''));
  const head = gws.map((gw, i) => `<th class="${gw === holdAfter + 1 ? 'tl-far' : ''}">${gw}${marks[i] ? `<br>${marks[i]}` : ''}</th>`).join('');
  const rows = left.map((c) => {
    const inWin = gws.filter((gw) => gw >= c.start_event && gw <= c.stop_event);
    const max = Math.max(0.1, ...inWin.map((gw) => values[gw]?.[c.name]?.value ?? 0));
    const cells = gws.map((gw) => {
      if (gw < c.start_event || gw > c.stop_event) return '<td class="tl-out"></td>';
      const v = values[gw]?.[c.name]?.value ?? 0;
      const level = Math.max(1, Math.round((v / max) * 4));
      const star = planned.get(c.id) === gw;
      return `<td class="tl-in tl-${level} ${star ? 'tl-plan' : ''}" title="GW${gw}: +${v.toFixed(1)} pts">${star ? '★' : ''}</td>`;
    }).join('');
    const p = plan.find((x) => x.chip.id === c.id);
    const status = p?.gw ? `GW${p.gw}` : p?.hold ? 'hold' : '';
    return `<tr><th class="tl-name">${c.label} <span class="muted small">${status}</span></th>${cells}</tr>`;
  }).join('');
  return `<section class="card">
      <h2>Season chip map</h2>
      <div class="grid-wrap"><table class="timeline"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
      <p class="legend">Darker = the chip adds more that week. ★ = planned. D = double gameweek, B = blank gameweek.
        Weeks after GW${holdAfter} are rougher guesses.</p>
    </section>`;
}

const CHIP_TIPS = {
  bboost: 'Best in a double gameweek, when your bench players play twice. Many managers Wildcard the week before to set up for it.',
  '3xc': 'Best on a reliable, high-scoring captain who has two matches in a double gameweek.',
  freehit: "Best in a big blank gameweek, when many of your players have no match, so you can field a full team for one week.",
  wildcard: "Best when lots of your squad need changing at once: before your teams' fixtures turn hard, or the week before a big double gameweek.",
};

// Season-long advice in plain words: what's known about blanks and doubles, and
// what each remaining chip is usually best for.
function strategyNotes(ctx, left, plan, bd) {
  if (!left.length) return '';
  const name = (id) => ctx.teamsById.get(id)?.short_name || '?';
  const known = bd.filter((b) => b.double.length || b.blank.length).map((b) => {
    const parts = [];
    if (b.double.length) parts.push(`<b>double</b> for ${b.double.length} team${b.double.length > 1 ? 's' : ''} (${b.double.map(name).join(', ')})`);
    if (b.blank.length) parts.push(`<b>blank</b> for ${b.blank.length} team${b.blank.length > 1 ? 's' : ''} (${b.blank.map(name).join(', ')})`);
    return `<li>GW${b.gw}: ${parts.join('; ')}</li>`;
  }).join('');
  const pending = unscheduled(ctx.fixtures).length;
  const knownText = known
    ? `<p class="small">Known so far:</p><ul class="small">${known}</ul>`
    : `<p class="small">No blank or double gameweeks have been announced for the rest of the season yet.</p>`;
  const tips = [...new Set(left.map((c) => c.name))]
    .map((n) => `<li><b>${CHIP_LABELS[n]}:</b> ${CHIP_TIPS[n] || ''}</li>`).join('');
  const holding = plan.some((p) => p.hold);
  return `<section class="card">
      <h2>Season strategy</h2>
      ${knownText}
      ${pending ? `<p class="small">${pending} postponed match${pending > 1 ? 'es' : ''} still need${pending > 1 ? '' : 's'} a new date; that usually creates a double gameweek.</p>` : ''}
      ${holding ? `<p class="small">Blanks and doubles usually come from cup matches clashing with league games, and are often announced in the second half of the season. When FPL adds them, this plan updates by itself and moves your held chips onto them.</p>` : ''}
      <ul class="small">${tips}</ul>
    </section>`;
}

function render(ctx) {
  if (!ctx.team) return `<section class="card"><p>Add your team ID first (see the Squad tab).</p></section>`;
  const nextGw = ctx.nextEvent?.id ?? 39;
  const status = chipStatus(ctx.bootstrap.chips, ctx.team.chips_used, nextGw);
  const left = status.filter((c) => c.state === 'available' || c.state === 'upcoming');
  const { from, to, proj } = chipProjection(ctx);
  const gws = [];
  for (let gw = from; gw <= to; gw++) gws.push(gw);

  const my = mySquad(ctx);
  const { values, hold, plan, holdAfter } = seasonChipPlan({
    left, squad: my.squad, bank: my.bank, sellPrices: my.sellPrices, players: ctx.bootstrap.players,
    proj, from, W: ctx.W, rules: { team_limit: ctx.bootstrap.rules.team_limit },
  });

  // Urgent: chips that expire soon.
  const expiring = left.filter((c) => c.state === 'available' && c.stop_event <= holdAfter);
  const urgent = expiring.map((c) => {
    const ev = ctx.bootstrap.events.find((e) => e.id === c.stop_event);
    const cd = ev ? countdown(ev.deadline_time) : null;
    return `<p class="alert">⏳ <b>${c.label}</b> must be played by the <b>GW${c.stop_event}</b> deadline (${ev ? ukDateTime(ev.deadline_time) : ''}${cd ? `, ${cd} from now` : ''}), or it's lost.</p>`;
  }).join('');

  const planRows = plan.map((p) => {
    const window = `GW${p.chip.start_event}–${p.chip.stop_event}`;
    const when = p.hold ? 'Hold for later' : p.gw ? `Play in <b>GW${p.gw}</b>${p.gw > holdAfter ? ' <span class="muted small">(provisional)</span>' : ''}` : '—';
    const gain = p.gw ? `<span class="xp">+${p.value.toFixed(1)}</span>` : '';
    const fh = p.chip.name === 'freehit' && p.gw ? freeHitTeam(ctx, values[p.gw].freehit.detail.team, p.gw, proj) : '';
    return `<div class="plan-row ${p.gw ? 'go' : ''}">
      <div class="plan-head"><b>${p.chip.label}</b> <span class="muted small">${window}</span> <span class="plan-when">${when}</span> ${gain}</div>
      <p class="small">${reasonFor(ctx, p, values, hold)}</p>${fh}</div>`;
  }).join('');

  // Table of values by gameweek, with blanks and doubles marked.
  const names = [...new Set(left.map((c) => c.name))];
  const bd = blankDoubleSummary(ctx.fixtures, ctx.bootstrap.teams.map((t) => t.id), from, to);
  const planned = new Map(plan.filter((p) => p.gw).map((p) => [`${p.gw}-${p.chip.name}`, true]));
  const rows = gws.map((gw, i) => {
    const b = bd[i];
    const divider = gw === holdAfter + 1
      ? `<tr><td colspan="${names.length + 1}" class="muted small">Further ahead: rougher, as these use your current squad and the fixtures as they stand</td></tr>`
      : '';
    const tag = `${b.double.length ? `<span class="tag-d" title="${b.double.length} teams play twice">DGW</span>` : ''}${b.blank.length ? `<span class="tag-b" title="${b.blank.length} teams have no match">BGW</span>` : ''}`;
    const cells = names.map((n) => {
      const chip = left.find((c) => c.name === n && gw >= c.start_event && gw <= c.stop_event);
      const v = values[gw]?.[n];
      if (!chip || !v) return '<td class="num muted">–</td>';
      return `<td class="num ${planned.has(`${gw}-${n}`) ? 'planned' : ''}">${v.value.toFixed(1)}</td>`;
    }).join('');
    return `${divider}<tr><td>GW${gw} ${tag}</td>${cells}</tr>`;
  }).join('');

  const used = status.filter((c) => c.state === 'used').map((c) => `${c.label} (GW${c.usedIn})`).join(', ') || 'none';
  const expired = status.filter((c) => c.state === 'expired').map((c) => c.label).join(', ');

  return `
    <section class="card">
      <h2>Chip plan</h2>
      ${urgent}
      ${plan.length ? planRows : '<p>You have no chips left this season.</p>'}
      <p class="muted small">Already used: ${used}.${expired ? ` Expired: ${expired}.` : ''} Values use your current squad${my.made.length ? ', including the transfers you entered' : ''}. When you change your squad, the plan updates.</p>
    </section>

    ${seasonTimeline(ctx, left, plan, values, gws, bd, holdAfter)}
    ${strategyNotes(ctx, left, plan, bd)}

    <section class="card">
      <h2>Points each chip adds, by gameweek</h2>
      <div class="grid-wrap"><table class="mini wide chip-table">
        <thead><tr><th>Gameweek</th>${names.map((n) => `<th class="num">${CHIP_LABELS[n]}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="muted small">Shaded = planned. "–" = outside that chip's window.</p>
    </section>

    <section class="card">
      <h2>This season's chip rules</h2>
      <ul class="small">
        <li>You get each chip twice: once for GW1–19 and once for GW20–38. First-half chips can't be carried over.</li>
        <li>Only one chip per gameweek.</li>
        <li>If you play the first Free Hit in GW19, you can't play the second one in GW20.</li>
        ${names.map((n) => `<li><b>${CHIP_LABELS[n]}:</b> ${CHIP_WHAT[n] || ''}</li>`).join('')}
        <li>Playing a Wildcard or Free Hit doesn't use up your saved free transfers.</li>
      </ul>
      <p class="muted small">Chip windows come from the FPL game data, so they always match the official rules.</p>
    </section>`;
}

export const chipsView = { render };
