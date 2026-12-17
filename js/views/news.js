// "Your team news" card: lets you set a player's chance of playing yourself
// (e.g. after a manager's press conference), before FPL updates its flags.

import { esc } from '../format.js';
import { NEWS_OPTIONS, loadOverrides, saveOverrides } from '../overrides.js';

const choiceText = (ctx, p) => `${p.web_name} — ${ctx.teamsById.get(p.team)?.short_name || '?'} ${p.position}`;

export function newsCard(ctx, { compact = false } = {}) {
  const o = ctx.overrides || { players: {} };
  const entries = Object.entries(o.players);
  const list = entries.map(([id, key]) => {
    const p = ctx.playersById.get(Number(id));
    if (!p) return '';
    const fpl = p.fplStatus === 'a' && (p.fplChance == null || p.fplChance === 100) ? 'fit' : `${p.fplChance ?? 0}%`;
    return `<li><b>${esc(p.web_name)}</b>: ${esc(NEWS_OPTIONS[key])} <span class="muted small">(FPL says ${fpl})</span>
      <button class="link" data-news-remove="${id}">remove</button></li>`;
  }).join('');
  if (compact) {
    return entries.length
      ? `<p class="small mode-note">📰 Using your own team news for ${entries.length} player${entries.length > 1 ? 's' : ''}: ${entries.map(([id, k]) => `${esc(ctx.playersById.get(Number(id))?.web_name)} (${esc(NEWS_OPTIONS[k])})`).join(', ')}. <a href="#squad">Change</a></p>`
      : '';
  }
  const opts = ctx.originalPlayers
    .filter((p) => p.can_select && !p.removed)
    .map((p) => `<option value="${esc(choiceText(ctx, p))}"></option>`).join('');
  return `<section class="card">
    <h2>Your team news</h2>
    <p class="small">Heard something FPL hasn't caught up with yet, like a press conference saying a player is fit,
      rested or injured? Set it here and every tab (lineup, captain, transfers, chips) updates straight away.
      It's saved in this browser and clears itself after the GW${ctx.nextEvent?.id ?? ''} deadline, when FPL's own news takes over again.</p>
    ${list ? `<ul>${list}</ul>` : ''}
    <div class="form-grid">
      <label>Player <input list="news-players" data-news="player" placeholder="Start typing a name"></label>
      <label>News <select data-news="key">${Object.entries(NEWS_OPTIONS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <button data-news="add">Apply</button>
    </div>
    <datalist id="news-players">${opts}</datalist>
  </section>`;
}

export function bindNews(root, ctx, rerender) {
  const change = (fn) => {
    const o = loadOverrides(ctx.nextEvent?.id);
    fn(o);
    saveOverrides(o);
    ctx.recompute();
    rerender();
  };
  root.querySelector('[data-news="add"]')?.addEventListener('click', () => {
    const text = root.querySelector('[data-news="player"]').value;
    const p = ctx.originalPlayers.find((x) => choiceText(ctx, x) === text);
    if (!p) { alert('Pick the player from the list as you type.'); return; }
    const key = root.querySelector('[data-news="key"]').value;
    change((o) => { o.players[p.id] = key; });
  });
  root.querySelectorAll('[data-news-remove]').forEach((b) => b.addEventListener('click', () => {
    change((o) => { delete o.players[b.dataset.newsRemove]; });
  }));
}
