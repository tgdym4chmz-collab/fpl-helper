// ============================================================================
//  FPL Helper: model settings
// ============================================================================
//  Every adjustable number the points model uses is in this file.
//  Change a number, save, and refresh the site. Nothing else needs editing.
//  Points values per goal, assist, clean sheet and so on are NOT here: they come
//  from the FPL game data, so they always match this season's scoring rules.
// ============================================================================

export const WEIGHTS = {
  // ---------------------------------------------------------------- Form
  // How much to trust the last few gameweeks compared with the whole season.
  // 0 = season only, 1 = recent games only. 0.35 leans on the season but
  // still reacts to hot or cold streaks.
  recentFormWeight: 0.35,

  // ---------------------------------------------------------------- Small samples
  // A player with few minutes is pulled towards the average for his position, so
  // one lucky goal doesn't make him look like a superstar. This is how many
  // "pretend average minutes" to add. Bigger = more cautious about small samples.
  // Tested on four past seasons (2022/23–2025/26): 900 with the price setting below
  // was slightly more accurate than any setting without it.
  shrinkMinutes: 900,
  // Pull small samples towards what players at the SAME PRICE do (1), or towards the
  // average for the position (0). Prices say a lot: a £15m forward isn't average.
  pricePrior: 1,
  // How much real goals count alongside expected goals (xG). A few players keep
  // finishing better than their xG. 0 = xG only.
  finishingWeight: 0.3,

  // ---------------------------------------------------------------- Minutes
  // Expected minutes when a player comes off the bench.
  subMinutes: 20,
  // Chance an unused regular comes on as a sub when he doesn't start.
  subAppearanceChance: 0.35,
  // How much the last 6 gameweeks count towards "will he start?" (vs the whole season).
  recentStartsWeight: 0.7,

  // ---------------------------------------------------------------- Injuries
  // For gameweeks after the next one, how many percentage points a doubtful or
  // injured player's chance of playing rises each week as he recovers.
  injuryRecoveryPerGw: 25,
  // Players flagged with no percentage (e.g. long-term injury) are treated as
  // this chance of playing in the next gameweek.
  unknownFlagChance: 0,

  // ---------------------------------------------------------------- Fixtures
  // Extra goals for playing at home (and fewer away). 1.10 = 10% more at home.
  // This season so far: home teams score 1.55 a game, away teams 1.24.
  homeAdvantage: 1.11,
  // Team strength mixes real goals and expected goals (xG). 0 = xG only,
  // 1 = actual goals only. xG is usually the better guide to the future.
  actualGoalsWeight: 0.3,
  // How much to trust each team's own numbers vs the league average.
  // Bigger = more cautious (teams look more alike).
  teamShrinkMatches: 6,

  // Multiplies expected points from goals and assists. 1 = no change.
  // The December 2026 accuracy check (docs/model-accuracy.md) found top attacking
  // predictions slightly high, but lowering this made the player ranking a bit
  // worse, so it stays at 1. Re-check with: node scripts/backtest.mjs --tune
  attackScale: 1,

  // ---------------------------------------------------------------- Defensive contributions
  // Actions needed to earn defensive contribution points (FPL rules:
  // defenders 10 clearances, blocks, interceptions and tackles; midfielders and
  // forwards 12, including recoveries). Check the FPL rules page if this changes.
  defconThreshold: { GKP: null, DEF: 10, MID: 12, FWD: 12 },

  // ---------------------------------------------------------------- Captain
  // A captain who might not play is risky. Captain score = xP × (chance of
  // playing) ^ this number. 0 = ignore risk, 2 = strongly prefer nailed players.
  captainRiskAversion: 1.5,

  // ---------------------------------------------------------------- Transfers
  // How many gameweeks ahead to judge a transfer on (also how many weeks the plan covers).
  decisionHorizon: 6,
  // Later gameweeks are less certain, so they count a little less. 0.85 means
  // next week counts 100%, the week after 85%, then 72%, and so on.
  futureDiscount: 0.85,
  // Points value of each free transfer you'd have next week. This is what you
  // give up by using a transfer now, so a move must beat it to be worth making.
  // Once you hold the maximum (5), a saved transfer is worth nothing extra.
  savedTransferValue: 1.5,
  // FPL rule: points deducted for each transfer beyond your free ones.
  hitCost: 4,
  // A hit is a certain loss for an uncertain gain, so the gain must beat it by this much too.
  hitMargin: 2,
  // Most points hits to take in one gameweek (1 = at most −4).
  maxHitsPerWeek: 1,
  // Small cost per transfer, so the plan doesn't swap players who are nearly identical.
  moveFriction: 0.4,
  // Stick with the last plan's chip timing unless another beats it by this many points,
  // so the advice doesn't flip back and forth when two options are level.
  planLoyalty: 1.5,
  // If a plan that includes the player most of your mini-league rivals own is within this
  // many points (over the whole plan) of the best plan, use it. At that distance it's a
  // coin toss on points, and it stops rivals pulling away when he scores.
  coverMargin: 2,
  // ...but only for a player at least this share of your rivals own.
  coverOwnership: 0.6,
  // Bench points matter a little (they come on when a starter doesn't play).
  benchWeight: 0.1,
  // How many players at each price level the solver considers. Bigger = more thorough but slower.
  solverDepth: 3,

  // ---------------------------------------------------------------- Chips
  // The chip planner looks at every gameweek left in the season. Values within this
  // many gameweeks are trusted; a chip whose window runs further than that can be
  // held for a double or blank gameweek that hasn't been announced yet.
  chipPlannerGws: 12,
  // A chip that can still be used after the gameweeks we can see is "held" unless
  // a gameweek in view beats this many points. These are rough values for a
  // typical double or blank gameweek later in the season, when chips usually
  // score most. Chips that expire soon (e.g. first-half chips by GW19) are always
  // used in their best week, since an unused chip is worth nothing.
  chipHoldValue: { bboost: 12, '3xc': 9, freehit: 14, wildcard: 20 },
  // Holding is also worth at least your normal weekly value for that chip × this.
  // A double gameweek typically gives around 1.7× a normal week's points (not every
  // player gets two matches).
  chipDoubleMultiplier: 1.7,

  // ---------------------------------------------------------------- New season
  // Early in a season there's little data, so the model leans on last season's
  // snapshot (data/last-season.json, saved automatically when a season ends).
  // A player's last-season minutes count this much as "evidence" (0.5 = half as
  // much as this season's), up to this many minutes.
  lastSeasonWeight: 0.5,
  lastSeasonMaxMinutes: 2700,
  // Team strength: last season counts as this many matches of evidence.
  lastSeasonTeamMatches: 10,
  // Newly promoted clubs, which weren't in last season's snapshot.
  // 1 = average. Attack below 1 = scores less; defence above 1 = concedes more.
  promotedTeamStrength: { attack: 0.8, defence: 1.2 },
  // Start chance: a guess (last season's share, or from price) counts as this many
  // matches, then real starts take over.
  startShrinkMatches: 4,

  // ---------------------------------------------------------------- Flags
  // A starter with less than this chance of starting gets a "rotation risk" warning.
  rotationRiskBelow: 0.7,
};
