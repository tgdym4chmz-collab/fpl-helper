// Turns the large raw FPL API responses into the smaller files the site reads.
// These are "pure" functions (no downloading, no files) so they are easy to test.

export const POSITIONS = { 1: 'GKP', 2: 'DEF', 3: 'MID', 4: 'FWD' };

// The FPL API sends some numbers as text ("5.2"). Convert them to real numbers.
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

const PLAYER_NUMBER_FIELDS = [
  'now_cost', 'chance_of_playing_next_round', 'chance_of_playing_this_round',
  'form', 'points_per_game', 'total_points', 'event_points', 'selected_by_percent',
  'minutes', 'starts', 'goals_scored', 'assists', 'clean_sheets', 'goals_conceded',
  'saves', 'bonus', 'bps', 'yellow_cards', 'red_cards', 'own_goals',
  'penalties_saved', 'penalties_missed',
  'expected_goals', 'expected_assists', 'expected_goals_conceded',
  'defensive_contribution', 'expected_goals_per_90', 'expected_assists_per_90',
  'expected_goals_conceded_per_90', 'saves_per_90', 'defensive_contribution_per_90',
  'starts_per_90', 'clean_sheets_per_90', 'cost_change_event', 'cost_change_start',
  'transfers_in_event', 'transfers_out_event', 'penalties_order', 'ep_next',
  'corners_and_indirect_freekicks_order', 'direct_freekicks_order',
];

export function trimPlayer(p) {
  const out = {
    id: p.id,
    code: p.code, // stays the same every season (ids don't)
    web_name: p.web_name,
    first_name: p.first_name,
    second_name: p.second_name,
    team: p.team,
    position: POSITIONS[p.element_type],
    status: p.status, // a = available, d = doubtful, i = injured, s = suspended, u = unavailable, n = not in squad
    news: p.news || '',
    news_added: p.news_added || null,
    can_select: p.can_select !== false,
    removed: !!p.removed,
  };
  for (const f of PLAYER_NUMBER_FIELDS) out[f] = num(p[f]);
  return out;
}

export function trimEvent(e) {
  return {
    id: e.id,
    name: e.name,
    deadline_time: e.deadline_time,
    finished: e.finished,
    data_checked: e.data_checked,
    is_previous: e.is_previous,
    is_current: e.is_current,
    is_next: e.is_next,
    average_entry_score: e.average_entry_score,
    highest_score: e.highest_score,
  };
}

export function trimBootstrap(b) {
  return {
    teams: b.teams.map((t) => ({ id: t.id, code: t.code, name: t.name, short_name: t.short_name })),
    players: b.elements.map(trimPlayer),
    events: b.events.map(trimEvent),
    // Chip rules come straight from the game, so they are always this season's rules.
    chips: b.chips.map((c) => ({
      id: c.id, name: c.name, number: c.number,
      start_event: c.start_event, stop_event: c.stop_event, chip_type: c.chip_type,
    })),
    rules: {
      squad_size: b.game_settings.squad_squadsize,
      squad_play: b.game_settings.squad_squadplay,
      team_limit: b.game_settings.squad_team_limit,
      total_spend: b.game_settings.squad_total_spend,
      max_extra_free_transfers: b.game_settings.max_extra_free_transfers,
      transfers_sell_on_fee: b.game_settings.transfers_sell_on_fee,
      transfers_cap: b.game_settings.transfers_cap,
      price_change_deadlines: b.game_config?.settings?.price_change_deadlines || [],
    },
    scoring: b.game_config?.scoring || {},
    total_players: b.total_players,
  };
}

export function trimFixture(f) {
  return {
    id: f.id,
    event: f.event, // null means "not yet scheduled" (often a postponed match)
    kickoff_time: f.kickoff_time,
    team_h: f.team_h,
    team_a: f.team_a,
    team_h_score: f.team_h_score,
    team_a_score: f.team_a_score,
    team_h_difficulty: f.team_h_difficulty,
    team_a_difficulty: f.team_a_difficulty,
    started: f.started,
    finished: f.finished || f.finished_provisional,
  };
}

// Per-player stats for each recent gameweek, from the event/{gw}/live endpoint.
// To keep the file small, each gameweek is a short list of numbers in the order
// given by RECENT_FIELDS, and players who played no minutes at all are left out.
// Result: { "<playerId>": [ [gw, minutes, starts, points, xg, xa, xgc, dc, bps, bonus, fixtures], ... ] }
export const RECENT_FIELDS = ['gw', 'minutes', 'starts', 'points', 'xg', 'xa', 'xgc', 'dc', 'bps', 'bonus', 'fixtures'];

export function mergeLive(liveByGw) {
  const out = {};
  for (const [gw, live] of liveByGw) {
    for (const el of live.elements) {
      const s = el.stats;
      if (!s) continue;
      (out[el.id] ||= []).push([
        gw, s.minutes, s.starts, s.total_points,
        num(s.expected_goals), num(s.expected_assists), num(s.expected_goals_conceded),
        s.defensive_contribution, s.bps, s.bonus,
        (el.explain || []).length, // number of fixtures: 0 = blank, 2 = double
      ]);
    }
  }
  for (const id of Object.keys(out)) {
    if (out[id].every((row) => row[1] === 0)) delete out[id];
  }
  return out;
}

export function trimTeam({ entry, history, transfers, picks, before = null, picksEvent, leagueIds = [] }) {
  return {
    id: entry.id,
    name: entry.name,
    started_event: entry.started_event,
    summary_overall_points: entry.summary_overall_points,
    summary_overall_rank: entry.summary_overall_rank,
    summary_event_points: entry.summary_event_points,
    last_deadline_bank: entry.last_deadline_bank,
    last_deadline_value: entry.last_deadline_value,
    last_deadline_total_transfers: entry.last_deadline_total_transfers,
    // Only the league names, ids and your rank — not other managers' details.
    leagues: (entry.leagues?.classic || [])
      .filter((l) => l.league_type === 'x') // 'x' = private (invitational) leagues
      // If you've chosen leagues in config/team.json, only those are saved (the repo is public).
      .filter((l) => !leagueIds.length || leagueIds.includes(l.id))
      .map((l) => ({ id: l.id, name: l.name, entry_rank: l.entry_rank, entry_last_rank: l.entry_last_rank })),
    history: history.current,
    past_seasons: history.past,
    chips_used: history.chips,
    transfers: transfers.map((t) => ({
      event: t.event, time: t.time,
      element_in: t.element_in, element_in_cost: t.element_in_cost,
      element_out: t.element_out, element_out_cost: t.element_out_cost,
    })),
    picks_event: picksEvent,
    picks: picks?.picks || [],
    active_chip: picks?.active_chip || null,
    entry_history: picks?.entry_history || null,
    // After a Free Hit, your real squad is the one from the gameweek before.
    before: before && { picks: before.picks || [], entry_history: before.entry_history || null },
  };
}
