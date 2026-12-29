// Draws a team on a pitch: starting XI, then the bench. Each player shows their
// shirt, name, next match and expected points. Tap one for their profile.

import { esc } from '../format.js';
import { shirtSvg } from './kits.js';

const ROWS = ['GKP', 'DEF', 'MID', 'FWD'];

/** "bou" / "BOU" (home in capitals), or "–" for a blank, "BOU+mci" for a double. */
export function nextFixtureText(ctx, id, gw) {
  const fx = ctx.proj?.get(id)?.gws[gw]?.fixtures || [];
  if (!fx.length) return '–';
  return fx.map((f) => {
    const n = ctx.teamsById.get(f.opponent)?.short_name || '?';
    return f.home ? n.toUpperCase() : n.toLowerCase();
  }).join('+');
}

const fixtureLabel = (ctx, id, gw) => {
  const fx = ctx.proj?.get(id)?.gws[gw]?.fixtures || [];
  return fx.length ? fx.map((f) => `${ctx.teamsById.get(f.opponent)?.short_name || '?'} (${f.home ? 'H' : 'A'})`).join(' ') : 'No match';
};

export function playerToken(ctx, id, gw, { captain, vice, tag, value, sub } = {}) {
  const p = ctx.playersById.get(id);
  if (!p) return '';
  const team = ctx.teamsById.get(p.team)?.short_name || '';
  const chance = p.status !== 'a' || (p.chance_of_playing_next_round ?? 100) < 100 ? p.chance_of_playing_next_round ?? 0 : null;
  const xp = value ?? (ctx.proj.get(id)?.gws[gw]?.xp ?? 0) * (id === captain ? 2 : 1);
  return `<button class="pt ${tag ? `pt-${tag.type}` : ''}" data-player="${id}" aria-label="${esc(p.web_name)}, ${esc(fixtureLabel(ctx, id, gw))}, ${xp.toFixed(1)} expected points${id === captain ? ', captain' : id === vice ? ', vice-captain' : ''}${tag ? `, ${esc(tag.label)}` : ''}">
    <span class="pt-shirt">${shirtSvg(team, p.position)}
      ${id === captain ? '<i class="arm">C</i>' : id === vice ? '<i class="arm vice">V</i>' : ''}
      ${chance != null ? `<i class="doubt">${chance}%</i>` : ''}
      ${tag ? `<i class="tag">${esc(tag.label)}</i>` : ''}</span>
    <span class="pt-name">${esc(p.web_name)}</span>
    <span class="pt-sub"><span>${esc(sub ?? fixtureLabel(ctx, id, gw))}</span><b>${xp.toFixed(1)}</b></span>
  </button>`;
}

/** t = { starters: [ids], bench: [ids], captain, vice, tags: Map(id → {type, label}) } */
export function renderPitch(ctx, t, gw) {
  const token = (id) => playerToken(ctx, id, gw, { captain: t.captain, vice: t.vice, tag: t.tags?.get(id) });
  const rows = ROWS.map((r) => `<div class="pt-row">${t.starters.filter((id) => ctx.playersById.get(id)?.position === r).map(token).join('')}</div>`).join('');
  return `<div class="pitch"><div class="pitch-lines" aria-hidden="true"></div>${rows}</div>
    <div class="bench"><div class="bench-title">Bench, in order</div><div class="pt-row">${t.bench.map(token).join('')}</div></div>`;
}
