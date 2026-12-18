// Draws a team on a football pitch: goalkeeper at the back, then defenders,
// midfielders and forwards, with the bench underneath.
// Each player shows a shirt, name, next opponent and expected points, plus
// badges: C / V (captain / vice), OUT (suggested sale), NEW (just bought), and
// a warning colour if they're injured or doubtful.

import { esc } from '../format.js';

const ROWS = ['GKP', 'DEF', 'MID', 'FWD'];

// Shirt colours by position (not club colours, so nothing is copied from the clubs).
const SHIRT = { GKP: '#f2b705', DEF: '#2e86de', MID: '#10ac84', FWD: '#e55039' };

function shirt(position, faded) {
  const c = SHIRT[position] || '#888';
  return `<svg class="shirt" viewBox="0 0 40 36" aria-hidden="true" ${faded ? 'style="opacity:.45"' : ''}>
    <path d="M13 2 L5 6 L1 14 L7 17 L9 13 L9 34 L31 34 L31 13 L33 17 L39 14 L35 6 L27 2 Q20 7 13 2 Z" fill="${c}" stroke="rgba(0,0,0,.35)" stroke-width="1"/>
  </svg>`;
}

/** "bou" / "BOU" (home in capitals), or "–" for a blank, "BOU+mci" for a double. */
export function nextFixtureText(ctx, id, gw) {
  const fx = ctx.proj?.get(id)?.gws[gw]?.fixtures || [];
  if (!fx.length) return '–';
  return fx.map((f) => {
    const n = ctx.teamsById.get(f.opponent)?.short_name || '?';
    return f.home ? n.toUpperCase() : n.toLowerCase();
  }).join('+');
}

function token(ctx, item, gw, opts) {
  const p = ctx.playersById.get(item.id);
  if (!p) return '';
  const mark = opts.marks?.get(item.id);
  const flagged = p.status !== 'a' || (p.chance_of_playing_next_round != null && p.chance_of_playing_next_round < 100);
  const role = item.id === opts.captainId ? '<span class="pt-badge cap">C</span>'
    : item.id === opts.viceId ? '<span class="pt-badge vice">V</span>' : '';
  const markHtml = mark ? `<span class="pt-mark ${mark.type}">${esc(mark.label)}</span>` : '';
  const chance = flagged ? `<span class="pt-chance">${p.chance_of_playing_next_round ?? 0}%</span>` : '';
  const xp = item.id === opts.captainId ? item.xp * 2 : item.xp;
  return `<div class="pt ${flagged ? 'flagged' : ''} ${mark ? `is-${mark.type}` : ''}" title="${esc(p.web_name)}${mark?.title ? ` — ${esc(mark.title)}` : ''}${flagged && p.news ? ` — ${esc(p.news)}` : ''}" data-player="${p.id}" role="button" tabindex="0" aria-label="${esc(p.web_name)}: player details">
      <div class="pt-shirt">${shirt(p.position, mark?.type === 'out')}${role}${chance}</div>
      <div class="pt-name">${esc(p.web_name)}</div>
      <div class="pt-sub">${esc(nextFixtureText(ctx, p.id, gw))} · ${xp.toFixed(1)}</div>
      ${markHtml}
    </div>`;
}

/**
 * @param {object} ctx
 * @param {object} t   { starters: [{id, xp}], bench: [{id, xp}], captainId, viceId, gw, marks: Map(id → {type, label, title}) }
 */
export function renderPitch(ctx, t) {
  const byPos = Object.fromEntries(ROWS.map((r) => [r, []]));
  for (const s of t.starters) {
    const p = ctx.playersById.get(s.id);
    if (p) byPos[p.position].push(s);
  }
  const rows = ROWS.map((r) => `<div class="pt-row">${byPos[r].map((s) => token(ctx, s, t.gw, t)).join('')}</div>`).join('');
  const bench = t.bench.map((s, i) => `<div class="pt-bench-slot"><span class="pt-bench-n">${i === 0 ? 'GK' : i}</span>${token(ctx, s, t.gw, t)}</div>`).join('');
  return `<div class="pitch-wrap">
      <div class="pitch" role="img" aria-label="Starting XI on a pitch">
        <div class="pitch-lines"></div>
        ${rows}
      </div>
      <div class="pt-bench" aria-label="Bench">${bench}</div>
    </div>`;
}
