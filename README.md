# FPL Helper

A personal Fantasy Premier League helper. It loads my team from the public FPL API and
helps with transfers, starting XI, captain and chips each gameweek. It's for personal,
non-commercial use, and it isn't affiliated with the Premier League.

**It never uses an FPL password or email.** It only reads public data that anyone can see
using a team ID.

## What it does (version 1)

| Tab | What it shows | Status |
|---|---|---|
| Home | The plan in plain words: what to do before the next deadline (with an "I've made these transfers" button), **your team on a pitch** (now, or after the suggested transfers), your live score during a gameweek, the plan for the next 5 weeks, chips, your leagues, **charts of your season** (points against the average, overall rank), and how the site works | ✅ Built |
| Squad | Your 15 players, with price, form, next 5 fixtures, injury news, price trends, set-piece duties and chips left. **Your team news**: set a player's chance of playing yourself | ✅ Built |
| Fixtures | A fixture planner up to the end of the season (3, 6, 8, 12 gameweeks or the rest of the season), rated by FPL difficulty or by the points model for attackers or defenders, plus the best teams to target in each 4-week block | ✅ Built |
| Lineup | Best XI on a pitch, bench order, captain and vice-captain, with reasons and a checklist of changes. **Try a change**: start a bench player instead of a starter, or pick your own captain, and see how it compares with the site's pick | ✅ Built |
| Transfers | Who to sell and buy (1 or 2 moves), gains over 1, 3 and 6 gameweeks, points hits, roll or use, **price watch**, **compare players** side by side, **plan your own transfers** over the next 6 gameweeks (bank, free transfers, hits and points against doing nothing), and corrections to estimates | ✅ Built |
| Players | **Player predictions** for every player: expected points for the next 1–6 gameweeks, value (points per £1m), form, ownership and price trend. A **Minutes and stats** view shows how likely each player is to start (rotation risk), minutes per start, xG, xA and defensive contributions per 90. Filter by position, price and name; tap a heading to sort | ✅ Built |
| Chips | A season-long plan for every chip you have left, **what if** (pick a chip and a week to compare with the plan), a season chip map, strategy notes and a suggested Free Hit team | ✅ Built |
| Rivals | Your mini-leagues: **what your rivals changed** each gameweek (most bought and sold among them), **gameweek awards** (manager of the week, best captain, captain fail, bench points, biggest hit, wooden spoon), gaps, rivals' captains and chips left, **head to head** against any rival, players they own that you don't, your differentials, projected points | ✅ Built |

**Player profiles**: tap any player's name (or their shirt on the pitch) to see their last 6 scores as a bar chart, minutes, xG, xA, defensive contributions and bonus each week, the next 6 fixtures with predicted points, season stats, news, set pieces, bookings and price trend.

The header always shows the time left until the next deadline and when the data was last updated.
The **Home** tab is the place to start each week. The other tabs have the details and reasons.
When you come back after the data has been updated, Home starts with **Since your last visit**: new injury news and price changes for your players, and whether the suggested transfers or captain have changed. This is remembered in your browser only.
**Deadlines in your calendar**: on Home, under the plan for the next few weeks, tap *Add all deadlines to my calendar* to download a calendar file with every deadline left this season and a reminder 3 hours before each. The plan also shows each deadline and warns when two are close together (as over Christmas).
**How did the predictions do?** Each data update saves the site's predictions for the next gameweek until its deadline (in `data/predictions.json`). Once that gameweek has finished, Home compares them with what happened: your team, your captain, the site's top 10 picks and the average miss.
**Which transfers is the site using?** Once you've told the site about transfers, a green line under the tabs lists them on every tab, with links to change or undo them. They're saved on that device only; *Copy to another device* makes a link that brings them to your phone or another browser.
**Busy weeks: rotation watch**: when matches come less than 4 days apart (as over Christmas), Home lists your players who don't always start and might be rested.
**Team news for your players**: Home lists FPL's latest news for your players and suggested buys, newest first, marked NEW if it's from the last 24 hours.
**Price changes**: Home lists the players likely to rise or fall at the next overnight price change, from your squad, the suggested buys, your own transfer plan and your **★ watchlist** (add a player from their profile; the Players tab can show the watchlist only).
**Gameweek so far / review**: during a gameweek, Home shows your points so far, which players have played, what the rest are expected to add (so a slow start isn't panic stations), and where you're on course to finish this week in your mini-leagues. Once it's finished, it becomes a review with **lessons**: how much was luck (players scoring above or below what was predicted before the deadline) and how much was decisions (your lineup and captain against the site's, bench points, whether transfers paid off). The live score includes **automatic substitutions** as they stand (a starter with 0 minutes is replaced by the first bench player who played, keeping a legal formation; the vice-captain takes over from a captain who didn't play) and **provisional bonus** worked out from each match's BPS before FPL confirms it (marked *). A **Recent weeks** table adds these up over time. Your picks each week are kept in `data/my-gws.json` for this.
**Booking watch**: players one yellow card from a ban are marked 🟨 (5 yellows by a club's 19th match = 1-match ban; 10 by the 32nd = 2 matches; 15 by the end = 3).
Home also gives your squad a **team rating** out of 100: its expected points over the next 6 gameweeks compared with the best squad the same money could buy, plus your weakest spots (the biggest upgrade you could afford for each player).

### Thinking ahead, not just week by week

Each week's transfers are chosen by looking 6 gameweeks ahead, and the search compares making a move
now with saving the transfer for later. On top of that, the Home tab plans the **next 5 weeks**: it
applies this week's moves, then works out next week's from the squad, bank and free transfers you'd
have by then, and so on, following the chip plan (a Free Hit week leaves your squad alone; a Wildcard
rebuilds it). The code is in `js/model/plan.js`. Only this week's step is firm: the plan is worked out
again every time the data updates.

### Telling the site about transfers you've made

FPL keeps your transfers private until the deadline, so the site can't see them straight away. Tap
**I've made these transfers** on the Home tab (or enter different ones on the Transfers tab) and
every tab updates to your new squad. This is saved in your browser only, and after the deadline the
site picks up your real squad by itself.

### Your team news

Heard at a press conference that a player is fit, rested or injured before FPL updates its flags?
On the **Squad** tab, under "Your team news", pick the player and set: fit, 75%, 50%, 25%, out this
week, or out for weeks. Every tab (lineup, captain, transfers, chips) updates straight away. It's saved
in your browser only and clears itself after the deadline, when FPL's own news takes over again. The
Home tab shows a reminder while any of your own news is in use. Code: `js/overrides.js`.

### Price watch

FPL changes prices overnight based on how many managers buy or sell a player compared with how many
own him. The exact rule is secret, so the site gives a rough guide (`js/model/market.js`): a player
with big net transfers for his ownership is flagged as likely to rise or fall. You'll see it on the
Home tab (if a suggested buy may rise), on Squad player cards, and in "Price watch" on the Transfers
tab, with the most bought and sold players. Moving early can save £0.1m, but waiting means you see
more team news first.

### Put it on your phone's home screen

Open the site in your phone's browser, then:
- **iPhone (Safari):** tap the Share button, then **Add to Home Screen**.
- **Android (Chrome):** tap the ⋮ menu, then **Add to Home screen** (or **Install app**).

It then opens full screen with its own icon, like an app.

### Deadline reminders

About 26 hours before every deadline, the scheduled Action opens a GitHub issue in this repo called
"GW16 checklist" (with the right gameweek number). It contains the transfers, lineup, captain, chip
advice and players to watch, and it @mentions you so GitHub notifies you.
- If the advice changes (for example, because of injury news), it adds a comment with the new plan.
  It won't do this more than once every 2 hours.
- About 3 hours before the deadline it adds a final check.
- After the deadline it closes the issue.

The code is in `scripts/reminder.mjs` and `scripts/lib/reminder.mjs`. The GitHub username and site
address it uses are in `config/team.json`. To preview the checklist on your own computer, run
`node scripts/reminder.mjs`. Without a GitHub token, it only prints the checklist and posts nothing.

## How it works

```
FPL public API ──► GitHub Action (every hour, only downloads when due) ──► data/*.json ──► website (GitHub Pages)
```

1. `.github/workflows/fetch-data.yml` runs `scripts/fetch-data.mjs` on GitHub's servers.
   It downloads only when it's worth it:
   - every 6 hours normally
   - every hour in the 24 hours before a deadline
   - every hour while matches are being played, so the live score stays fresh
   - just after a deadline
   - after the overnight price changes
2. The script trims the data down and saves it in `data/`.
3. The website (`index.html` and the `js/` folder) reads those files and works everything
   out in your browser.

Your browser can't call the FPL API directly, because FPL blocks this. That's why the Action
saves a copy of the data in the repo.

### Files

| Path | What it's for |
|---|---|
| `config/team.json` | The season, your team ID for that season, leagues to follow, GitHub username for reminders, site address |
| `scripts/fetch-data.mjs` | Downloads the data |
| `scripts/lib/` | Helpers for trimming the data and the download timetable |
| `js/model/` | The rules and maths, used by both the site and the tests |
| `js/views/` | One file per tab |
| `data/` | Saved data. **Don't edit by hand**: the Action overwrites it. `data/seasons/` keeps one snapshot per finished season |
| `tests/` | Automatic checks of the rules |

### FPL API endpoints used (checked working December 2026)

- `bootstrap-static/`: players, teams, gameweeks, deadlines, this season's chip rules and scoring
- `fixtures/`: all fixtures and difficulty ratings
- `event/{gw}/live/`: per-player stats for each recent gameweek
- `entry/{id}/`, `entry/{id}/history/`, `entry/{id}/transfers/` and `entry/{id}/event/{gw}/picks/`: your team

The private `my-team/` endpoint needs a login, so the site **estimates** free transfers and
selling prices instead. You'll be able to correct these on the site.

## The expected points (xP) model

The code is in `js/model/xp.js`. **All the adjustable numbers are in `config/weights.js`**, and each one
has a comment explaining what it does. Points per goal, assist, clean sheet and so on aren't in that
file: they're read from the FPL game data, so they always match this season's rules (for example,
10 points for a goalkeeper goal).

For each player and each upcoming match, the model works through four questions:

1. **Will he be available?**
   - Uses FPL's injury flag and "chance of playing".
   - Return dates in the news are read too. "Expected back 26 Dec" means 0% before that date and 75% after it.
   - Doubtful players recover 25% per gameweek further ahead.
   - "Unknown return date" means he's out for the whole projection.
2. **Will he start, and for how long?**
   - Based on his share of starts: the last 6 gameweeks count 70% and the whole season 30%.
   - Also his average minutes per start, which gives the chance of playing 60+ minutes.
3. **What will he do?**
   - His rates per 90 minutes for expected goals, expected assists, defensive actions, saves, bonus and cards.
   - Each rate blends the whole season with recent form.
   - Players with few minutes are pulled towards the average for their position, so one lucky game doesn't count for too much.
4. **Against whom?**
   - Each team's attack and defence strength comes from real goals and expected goals per match.
   - That sets the expected goals for each side in the fixture, with a boost for playing at home.
   - Those numbers drive goals, assists, clean-sheet chance (`e^-(opponent's expected goals)`), goals-conceded deductions and saves.

Defensive contribution points use the chance of reaching the threshold (10 actions for defenders, 12 for
midfielders and forwards). A double gameweek adds both matches together, and a blank scores 0.

On the Lineup tab, tap any player to see the full breakdown. The captain is the starter with the highest
xP × (chance of playing)^1.5, so a doubtful player drops down the list.

### How accurate is it?

`scripts/backtest.mjs` goes back to each past gameweek, rebuilds the data as it was before that
deadline, makes predictions and compares them with what actually happened. It also scores two simple
rules of thumb (points per game, and recent form) the same way. The latest results are in
[docs/model-accuracy.md](docs/model-accuracy.md), and the **Model accuracy** Action updates them
monthly.

In December 2026 (GW6–15), the model beat both rules of thumb on every measure:
- **Average error:** 2.19 points, vs 2.31 for form and 2.48 for points per game.
- **Top 20 picks:** the 20 players it rated highest each week averaged 4.79 points, vs 3.73 and 3.31.

On 18 December 2026, `node scripts/backtest.mjs --tune` and `--combo` were used to retune
`shrinkMinutes` from 450 to 1350 (pull small samples harder towards the positional average). That
raised the top-20 figure from 4.42 to 4.79 with no change in the average error. Re-run the tuning
every couple of months: settings that fit 10 gameweeks may not suit the whole season.

## Mini-league rivals

`scripts/fetch-data.mjs` downloads your private leagues' tables, then each rival's latest team and
chips. It does this after every deadline and every 12 hours, and saves them to `data/rivals.json`.
- **Which leagues:** by default, every private league you're in with 50 or fewer managers. To choose
  them yourself, put their ids in `leagueIds` in `config/team.json`. A league's id is the number in
  its address on the FPL website.
- **Which rivals:** in leagues over 12 managers, it follows the top 3 plus the managers ranked closest to you.
- **Privacy:** the repo is public, so managers' **real names are never saved**, only their team
  names. A rival's new transfers only become public after each deadline.

The Rivals tab shows:
- **Effective ownership (EO):** the rivals' average multiplier for a player (captain = 2). A player
  with high EO that you don't own costs you ground whenever he scores.
- **Differentials:** players you own that few rivals do. They're how you catch up.

### League mode

On the **Lineup** and **Transfers** tabs, the "Advice for" menu lets you switch from "Overall
points" to one of your leagues. Your choice is saved in your browser only.
- **Leading the league:** advice leans slightly towards players your rivals own and captain, so
  their good weeks are your good weeks too and your lead stays safe.
- **Chasing:** advice leans slightly towards differentials, because you can only catch up when
  players they don't own score.
- The lean is small (`leagueModeWeight` in `config/weights.js`, 0.15 = up to 15%), so it only
  tips close decisions. The points shown are always the plain predictions.

## How transfers are decided

The code is in `js/model/transfers.js` and `js/model/estimates.js`.

- **Squad score:** for each gameweek, the best XI's expected points, plus the captain's points again,
  plus 10% of the bench's points.
- **A transfer's gain:** how much it improves that score, re-picking the lineup and captain every
  week, over the next 6 gameweeks. Later weeks count a bit less (`futureDiscount`).
- **What's searched:**
  - every affordable single transfer in the same position, within the 3-per-club limit
  - pairs of transfers, including a cheaper downgrade that pays for an upgrade elsewhere
- **Hits and rolling:**
  - each transfer beyond your free ones costs 4 points
  - each free transfer you'll have next week is worth `savedTransferValue` points (1.5)
  - once you hold 5, rolling gains nothing, so it's "use it or lose it"
- **The recommendation:** whichever option scores highest out of rolling, the best single transfer
  and the best pair.

**Estimates you can correct on the Transfers tab.** Corrections are saved in your browser only and reset
after the deadline.
- **Free transfers:** worked out from your history.
  - You gain 1 a week, up to 5.
  - Wildcard and Free Hit weeks keep your free transfers but don't add one.
  - Any week with a points hit tells us the exact number, so the estimate corrects itself there.
- **Selling prices:** the price you paid (from your transfer history) plus half of any rise, rounded down.
- **Transfers already made:** FPL only shows your new squad after the deadline. Enter the transfers
  you've made and every tab will use your real squad.

## How chips are planned

The code is in `js/model/chips.js` and `js/model/optimise.js`. The planner looks at **every gameweek
left in the season**. The next 12 (`chipPlannerGws`) are trusted; weeks after that are rougher,
because they use your current squad and the fixtures as they stand.

**What each chip is worth in each gameweek** (using your current squad):

| Chip | Worth |
|---|---|
| Bench Boost | your bench's expected points |
| Triple Captain | your captain's expected points again |
| Free Hit | the best squad you could afford for that one week, minus your own squad |
| Wildcard | the best squad for the 6 weeks from then, minus your own squad, over those weeks |

**The best squad** is built by the code in `optimise.js`:
1. Fill the bench with the cheapest players.
2. Pick the highest-scoring XI, keeping to 3 per club.
3. Make the least costly downgrades until it fits the budget.
4. Spend whatever is left on upgrades.

It tries every formation and keeps the best.

**The plan** picks a gameweek for each chip, keeping to this season's rules:
- each chip only inside its own window (GW1–19 or GW20–38, taken from the FPL game data)
- one chip per gameweek
- no Free Hit in back-to-back weeks (GW19 and GW20)

A chip that expires within the trusted weeks is always played in its best week. A chip whose window
runs past them is **held**, unless some week (however far ahead) beats what it's likely to be worth
in a double or blank gameweek that hasn't been announced yet. That's the larger of `chipHoldValue` and your normal weekly value
for the chip × `chipDoubleMultiplier`. When FPL announces blank and double gameweeks, they show up
in the fixtures and the plan updates by itself, even if they're 15 weeks away.

The Chips tab also shows a **season chip map** (every chip's window, how much it adds each week, and
where it's planned) and a **season strategy** card: known blanks and doubles, and what each chip
you have left is usually best for.

## Planning fixtures further ahead

The Fixtures tab can show up to the end of the season. "Rate by" changes the colours:
- **FPL difficulty:** FPL's own 1–5 rating.
- **For attackers:** goals the team is expected to score in each match, from the points model.
- **For defenders:** the chance of a clean sheet in each match, from the points model.

"Teams to target" splits the rest of the season into 4-week blocks and lists the 3 best teams for
attackers and for defenders in each, so you can buy into a team just before its good run.
The code is in `js/model/fixtures.js`.

## Setting it up on GitHub (one-off)

1. **Turn on the website:**
   - Go to **Settings → Pages**.
   - Set Source to **Deploy from a branch**.
   - Choose the repo's default branch and the **/ (root)** folder, then click **Save**.
   - After a couple of minutes, the site is at `https://<your-username>.github.io/fpl-helper/`.
2. **Check the Actions are allowed:**
   - Go to **Settings → Actions → General**.
   - Under Workflow permissions, choose **Read and write permissions** and save. The data fetch needs
     this to save data and post reminders.
3. **Start the first data fetch:** go to **Actions → Fetch FPL data → Run workflow**. After that, it
   runs every hour by itself.
4. **Get the reminders on your phone:**
   - Install the GitHub app and turn on notifications.
   - Or check that **Settings (your profile) → Notifications** sends emails for things you're
     @mentioned in.

## Running it on your own computer (optional)

You need [Node.js](https://nodejs.org) version 20 or newer. Choose the "LTS" download.

```bash
node scripts/fetch-data.mjs
```

```bash
node scripts/serve.mjs
```

Then open http://localhost:8080 in your browser.

To run the tests:

```bash
npm test
```

## Changing the team

Edit `config/team.json` and change `teamId`. To find a team ID, open the **Points** page on
fantasy.premierleague.com in a browser. The number after `/entry/` in the address bar is the ID.

## Season to season

The site is built to keep working every season without code changes.

| When | What happens by itself |
|---|---|
| **End of the season** (GW38 final) | A snapshot of every player's and club's numbers is saved to `data/last-season.json` (and a copy in `data/seasons/`). The site shows your final points, rank and league positions, plus the checklist below. |
| **Summer break** | The data keeps refreshing every 6 hours, waiting for the new game. |
| **New game opens** (usually July) | The site spots the new season. Your old team ID is ignored (IDs are new each season, so the old number could now be someone else's team) and the site asks you to update it. |
| **Before your first deadline** | Your squad isn't public yet, so the Squad, Lineup and Transfers tabs suggest a **starting squad** for £100m, judged over the first 6 gameweeks. |
| **First weeks of the season** | Predictions lean on last season's snapshot: each player's own per-90 numbers and how often he started, and each club's strength. Promoted clubs start as below average. As this season's matches build up, they take over. Settings: the *New season* section of `config/weights.js`. |
| **Reminders** | Each reminder issue is tagged with its season, so GW1 next season never gets mixed up with GW1 this season. |

If a team or league ID stops working, the rest of the data still downloads: the site tells you
what's wrong instead of breaking.

### Each summer: your checklist (about 10 minutes)

1. When the new FPL game opens, sign in on the FPL website or app and **register your team**.
   You don't need to pick a squad yet: the site will suggest one.
2. Find your **new team ID** (see *Changing the team* above).
3. On GitHub, edit `config/team.json`: put the new ID in `teamId`, and the new season in `season`,
   for example `"2027/28"`. Commit the change.
4. **Leagues:** open each mini-league on the FPL website and check the number in its address still
   matches `leagueIds`. Update any that have changed.
5. **Rules:** read the FPL rules page for changes. Chips, prices, squad rules and points per action
   are read from the game automatically. These are not, so check them in `config/weights.js`:
   - `defconThreshold` (defensive contributions needed for points: 10 for defenders, 12 for others in 2026/27)
   - `hitCost` (points per extra transfer: 4 in 2026/27)
6. Run the **Fetch FPL data** Action once by hand (Actions tab → Fetch FPL data → Run workflow) and
   check the site.

## Later: full-season planner

Built: the starting squad builder, fixture planning to the end of the season, and a season-long
chip plan. Ideas for later: editing a player's prediction by hand, price change warnings, planning
transfers several weeks ahead, comparing players side by side.
