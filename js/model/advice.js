// The whole weekly recommendation in one place: transfers, then the lineup and
// captain for the squad you'd have after them, then chips. Used by the deadline
// reminder (GitHub issue), so it uses the estimates only (no browser corrections).

import { buildModel, projectAll } from './xp.js';
import { estimateFreeTransfers, squadPrices } from './estimates.js';
import { suggestTransfers, freeTransfersNextWeek } from './transfers.js';
import { planAhead } from './plan.js';
import { pickLineup, pickCaptains } from './lineup.js';
import { chipStatus, seasonChipPlan } from './chips.js';

const gwPlay = (g) => (!g || !g.fixtures.length ? 0 : 1 - g.fixtures.reduce((a, f) => a * (1 - f.pPlay), 1));

/**
 * @param {object} data  { bootstrap, fixtures, recent, team }
 * @param {object} W     weights
 */
/**
 * This week's suggested transfers and the squad after them. The chip plan and the
 * weeks ahead start from this squad, on every tab, so they all agree.
 * Note: updates sellPrices (adds the players bought).
 */
export function applySuggested({ squad, bank, ft, sellPrices, players, proj, gw, W, rules }) {
  const gws = [];
  for (let g = gw; g <= Math.min(gw + 5, 38); g++) gws.push(g);
  const tr = suggestTransfers({ squad, bank, ft, sellPrices, players, proj, gws, W, rules });
  const moves = tr.choice.result ? tr.choice.result.moves : [];
  const outIds = new Set(moves.map((m) => m.out.id));
  const out = squad.filter((p) => !outIds.has(p.id)).concat(moves.map((m) => m.in));
  const newBank = bank + moves.reduce((a, m) => a + sellPrices.get(m.out.id) - m.in.now_cost, 0);
  for (const m of moves) sellPrices.set(m.in.id, m.in.now_cost);
  return { tr, moves, squad: out, bank: newBank };
}

export function weeklyAdvice({ bootstrap, fixtures, recent, team, lastSeason }, W, overrides = {}) {
  const next = bootstrap.events.find((e) => e.is_next);
  if (!next || !team?.picks?.length) return null; // no deadline, or no squad yet
  const gw = next.id;
  const playersById = new Map(bootstrap.players.map((p) => [p.id, p]));
  const to = 38; // the chip plan looks at the whole rest of the season
  // The website passes in projections it has already worked out (faster).
  const proj = overrides.proj || projectAll(buildModel({ bootstrap, fixtures, recent, lastSeason }, W), bootstrap.players, gw, to);

  const maxFt = 1 + (bootstrap.rules.max_extra_free_transfers ?? 4);
  // Estimates, unless the website passes in your corrections.
  const ft = overrides.ft ?? estimateFreeTransfers(team.history, team.chips_used, maxFt, W.hitCost).ft;
  const prices = squadPrices(team.picks, team.transfers, team.chips_used, playersById);
  const sellPrices = new Map(overrides.sellPrices || [...prices].map(([id, v]) => [id, v.sell]));
  const bank = overrides.bank ?? team.entry_history?.bank ?? team.last_deadline_bank ?? 0;
  const squad = overrides.squad || team.picks.map((pk) => playersById.get(pk.element));

  // 1. Transfers
  const after = applySuggested({ squad, bank, ft, sellPrices, players: bootstrap.players, proj, gw, W, rules: { team_limit: bootstrap.rules.team_limit, maxFt } });
  const { tr, moves, squad: newSquad, bank: newBank } = after;

  // 2. Lineup and captain for the squad after those transfers
  const items = newSquad.map((p) => {
    const g = proj.get(p.id)?.gws[gw];
    return { id: p.id, position: p.position, xp: g?.xp ?? 0, pPlay: gwPlay(g) };
  });
  const lineup = pickLineup(items);
  const caps = pickCaptains(lineup.starters, W.captainRiskAversion);

  // 3. Chips (with the squad after transfers)
  const status = chipStatus(bootstrap.chips, team.chips_used, gw);
  const left = status.filter((c) => c.state === 'available' || c.state === 'upcoming');
  const season = seasonChipPlan({
    left, squad: newSquad, bank: newBank, sellPrices, players: bootstrap.players, proj, from: gw, W,
    rules: { team_limit: bootstrap.rules.team_limit },
  });
  const chipPlan = season.plan;

  // 4. Looking ahead: the following weeks' transfers, carrying on from this week's.
  let ahead = [];
  const weeks = overrides.aheadWeeks ?? 0;
  if (weeks > 0 && gw < 38) {
    const chipNow = chipPlan.find((p) => p.gw === gw)?.chip.name;
    const ftNext = chipNow === 'freehit' || chipNow === 'wildcard' ? ft : freeTransfersNextWeek(ft, moves.length, maxFt);
    ahead = planAhead({
      squad: chipNow === 'freehit' ? squad : newSquad, bank: chipNow === 'freehit' ? bank : newBank, ft: ftNext,
      sellPrices, players: bootstrap.players, proj, fromGw: gw + 1, weeks, W,
      chipPlan: chipPlan.map((p) => ({ ...p, detail: p.gw ? season.values[p.gw]?.[p.chip.name]?.detail : null })),
      rules: { team_limit: bootstrap.rules.team_limit, maxFt },
    });
  }

  // 5. Warnings: injured or doubtful players in the squad
  const flagged = squad
    .filter((p) => p.status !== 'a' || (p.chance_of_playing_next_round != null && p.chance_of_playing_next_round < 100))
    .map((p) => ({ id: p.id, name: p.web_name, status: p.status, chance: p.chance_of_playing_next_round, news: p.news }));

  const name = (id) => playersById.get(id)?.web_name ?? '?';
  return {
    gw,
    deadline: next.deadline_time,
    ft,
    bank,
    transfers: {
      n: tr.choice.n,
      hits: tr.choice.hits,
      hitCost: tr.choice.hitCost,
      moves: moves.map((m) => ({
        out: m.out.id, in: m.in.id, outName: m.out.web_name, inName: m.in.web_name, price: m.in.now_cost,
        inTeam: bootstrap.teams.find((t) => t.id === m.in.team)?.short_name ?? '',
      })),
      gain1: tr.choice.result?.gain1 ?? 0,
      gain3: tr.choice.result?.gain3 ?? 0,
      gain6: tr.choice.result?.gain6 ?? 0,
      bestAlternative: tr.options.filter((o) => o.n > 0 && o !== tr.choice).sort((a, b) => b.net - a.net)[0]?.result?.moves
        .map((m) => `${m.out.web_name} → ${m.in.web_name}`).join(', ') ?? null,
    },
    lineup: {
      formation: lineup.formation,
      starters: lineup.starters.map((p) => ({ id: p.id, name: name(p.id), position: p.position, xp: p.xp })),
      bench: lineup.bench.map((p) => ({ id: p.id, name: name(p.id), position: p.position, xp: p.xp })),
      captain: { id: caps.captain.id, name: name(caps.captain.id), xp: caps.captain.xp },
      vice: { id: caps.vice.id, name: name(caps.vice.id), xp: caps.vice.xp },
      projected: lineup.total + caps.captain.xp,
    },
    chips: chipPlan.map((p) => ({ name: p.chip.name, label: p.chip.label, start: p.chip.start_event, stop: p.chip.stop_event, gw: p.gw, value: p.value, hold: p.hold })),
    ahead: ahead.map((st) => ({
      gw: st.gw, ftBefore: st.ftBefore, chip: st.chip, hits: st.hits, hitCost: st.hitCost, rebuilt: !!st.rebuilt,
      gain3: st.gain?.gain3 ?? 0,
      moves: st.moves.map((m) => ({
        out: m.out.id, in: m.in.id, outName: m.out.web_name, inName: m.in.web_name, price: m.in.now_cost,
        inTeam: bootstrap.teams.find((t) => t.id === m.in.team)?.short_name ?? '',
      })),
    })),
    flagged,
  };
}

/**
 * A short "fingerprint" of the decisions, so we can tell if the advice has
 * changed since the last reminder (e.g. after injury news).
 */
export function adviceFingerprint(a) {
  if (!a) return '';
  return [
    `t:${a.transfers.moves.map((m) => `${m.out}>${m.in}`).sort().join(',')}`,
    `c:${a.lineup.captain.id}`,
    `v:${a.lineup.vice.id}`,
    `xi:${a.lineup.starters.map((p) => p.id).sort((x, y) => x - y).join(',')}`,
    `chip:${a.chips.filter((c) => c.gw === a.gw).map((c) => c.name).join(',')}`,
  ].join('|');
}
