// Transfer trends and price change warnings.
//
// FPL changes prices overnight based on how many managers buy or sell a player,
// compared with how many own him. The exact rule is secret, so this is a rough
// guide only: it ranks players by net transfers this gameweek as a share of their
// owners. Big movers tend to change price within a day or two.

const fmtK = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(n) >= 1000 ? `${Math.round(Math.abs(n) / 1000)}k` : Math.abs(n)}`;

/**
 * @returns {{ net, ratio, level: 'up2'|'up'|'down'|'down2'|null, changed, netText }}
 *  up2/down2 = being bought/sold fast, up/down = steadily
 */
export function marketTrend(p, totalPlayers) {
  const owners = Math.max(1, ((p.selected_by_percent || 0) / 100) * (totalPlayers || 1));
  const net = (p.transfers_in_event || 0) - (p.transfers_out_event || 0);
  const ratio = net / owners;
  let level = null;
  if (net >= 50000 && ratio >= 0.08) level = 'up2';
  else if (net >= 20000 && ratio >= 0.03) level = 'up';
  else if (net <= -50000 && ratio <= -0.08) level = 'down2';
  else if (net <= -20000 && ratio <= -0.03) level = 'down';
  return { net, ratio, level, changed: p.cost_change_event || 0, netText: fmtK(net) };
}

export const TREND_TEXT = {
  up2: 'being bought fast: price likely to rise soon',
  up: 'being bought: price may rise',
  down: 'being sold: price may fall',
  down2: 'being sold fast: price likely to fall soon',
};

/** The most bought and most sold players this gameweek. */
export function marketMovers(players, totalPlayers, n = 6) {
  const rows = players.filter((p) => !p.removed).map((p) => ({ p, ...marketTrend(p, totalPlayers) }));
  return {
    bought: rows.slice().sort((a, b) => b.net - a.net).slice(0, n),
    sold: rows.slice().sort((a, b) => a.net - b.net).slice(0, n),
  };
}

/** The next overnight price change time, from the game's own list (or null). */
export function nextPriceChange(times, now = new Date()) {
  return (times || []).map((t) => new Date(t)).filter((d) => d > now).sort((a, b) => a - b)[0] || null;
}
