# FPL Helper

A personal Fantasy Premier League helper. It loads my team from the public FPL API and says what to
do each gameweek: transfers, chips, starting XI and captain. It's for personal, non-commercial use,
and it isn't affiliated with the Premier League.

**It never uses an FPL password or email.** It only reads public data that anyone can see using a
team ID. It uses no paid services.

## What's on the site

| Tab | What it's for |
|---|---|
| **My team** | This week's answer: what to do in numbered steps, why, the team to pick on a pitch, the weeks ahead, and how the last gameweek went |
| **Planner** | The next 6 gameweeks one by one, the options compared, your chips (you can choose the week yourself), and places to change things: players you want or don't want, transfers you've made, free transfers, prices and team news |
| **Players** | Expected points and stats for every player, and a fixture planner for every club |
| **Leagues** | Your mini-leagues: players who can hurt you, players who give you an edge, head to head, and the table |

Tap any player for their recent scores, fixtures, stats and news.

**Check a team.** On My team, tap *Check a different team from a screenshot* and choose a screenshot
of Pick Team in the FPL app. The site reads the names, gives the team's expected points and suggests
line-up fixes and the best one, two or three changes, which you can try with one tap. The picture is
read on your own device by a free text reader (Tesseract) and is never uploaded. If a name is misread,
add or remove players by hand. In a Free Hit week, *This is my GW… team* shows it on My team.

**One plan, everywhere.** My team, the Planner and the deadline reminder all show the same plan
(`data/plan.json`), so they can't disagree. In a Free Hit week the plan lists the full 15 players
and tells you not to make normal transfers.

**Tell the site what you've done.** FPL hides your changes until the deadline. Tap **I've done this**
on My team, or enter something different in the Planner under *Correct something*. This is saved on
your device only and resets after the deadline.

### Put it on your phone's home screen

Open the site in your phone's browser, then:
- **iPhone (Safari):** tap the Share button, then **Add to Home Screen**.
- **Android (Chrome):** tap the ⋮ menu, then **Add to Home screen** (or **Install app**).

It then opens full screen with its own icon, like an app.

### Deadline reminders

About 26 hours before every deadline, the scheduled Action opens a GitHub issue in this repo called
"GW16 checklist" (with the right gameweek number). It contains the same plan as the website: chip, transfers, full team, captain and
players to check, and it @mentions you so GitHub notifies you.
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
3. `scripts/build-plan.mjs` works out the plan and saves it as `data/plan.json`.
4. The website (`index.html` and the `js/` folder) shows it. If you change something on the site, the
   same planner runs again in your browser.

Your browser can't call the FPL API directly, because FPL blocks this. That's why the Action
saves a copy of the data in the repo.

### Files

| Path | What it's for |
|---|---|
| `config/team.json` | The season, your team ID for that season, leagues to follow, GitHub username for reminders, site address |
| `scripts/fetch-data.mjs` | Downloads the data |
| `scripts/build-plan.mjs` | Works out the plan |
| `scripts/lib/` | Helpers for trimming the data and the download timetable |
| `js/model/` | The rules and maths, used by both the site and the tests |
| `js/views/` | What each tab looks like |
| `vendor/highs/` | HiGHS, the free open-source solver (MIT licence) |
| `vendor/tesseract/` | Tesseract, the free open-source text reader for screenshots (Apache licence). Loaded only when you choose a picture |
| `data/` | Saved data. **Don't edit by hand**: the Action overwrites it. `data/seasons/` keeps one snapshot per finished season |
| `tests/` | Automatic checks of the rules |

### FPL API endpoints used (checked working December 2026)

- `bootstrap-static/`: players, teams, gameweeks, deadlines, this season's chip rules and scoring
- `fixtures/`: all fixtures and difficulty ratings
- `event/{gw}/live/`: per-player stats for each recent gameweek
- `entry/{id}/`, `entry/{id}/history/`, `entry/{id}/transfers/` and `entry/{id}/event/{gw}/picks/`: your team

The private `my-team/` endpoint needs a login, so the site **estimates** free transfers and
selling prices instead. You can correct these in the Planner.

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
   - Learned from about 30,000 player-matches over four past seasons (`startModel`).
   - It looks at which of the last 6 matches he started (the latest count most), whether he was left
     out completely or played 85+ minutes last time, his starts all season, short rests, and whether
     FPL managers are buying or selling him.
   - If you know better, choose *Will start* in the Planner's team news or on Check a team.
   - Also his average minutes per start, which gives the chance of playing 60+ minutes.
3. **What will he do?**
   - His rates per 90 minutes for expected goals, expected assists, defensive actions, saves, bonus and cards.
   - Each rate blends the whole season with recent form.
   - Players with few minutes are pulled towards what players at the same price usually do, so one lucky game doesn't count for too much.
4. **Against whom?**
   - Each team's attack and defence strength comes from real goals and expected goals per match.
   - That sets the expected goals for each side in the fixture, with a boost for playing at home.
   - Those numbers drive goals, assists, clean-sheet chance (`e^-(opponent's expected goals)`), goals-conceded deductions and saves.

Tap any player and open *Why … points?* to see where the number comes from.

Defensive contribution points use the chance of reaching the threshold (10 actions for defenders, 12 for
midfielders and forwards). A double gameweek adds both matches together, and a blank scores 0.

**Captain and vice** are chosen as a pair: the captain's expected points, plus the vice's points for the
times the captain doesn't play. Anyone less than 60% likely to play is ruled out.

**The starting XI** is the one expected to score most with automatic subs counted, so a player who might
be rested costs less if a good sub is ready. Team totals on the site include subs and the vice stepping in.

### How accurate is it?

The fairest test is this season, GW6–17: the starts model was learned only from earlier seasons, and every
week uses the real prices, clubs, ownership and transfers from before that deadline. Old injury flags
aren't available, so everyone is treated as fit.

| Version | Match with real points (1 = perfect) | Average points of its top 20 picks |
|---|---|---|
| Learned starts model (used now) | 0.36 | 4.77 |
| The same, ignoring transfers | 0.35 | 4.53* |
| Old starts estimate | 0.31 | 4.49* |
| Recent form | 0.26 | 3.98 |
| Points per game | 0.21 | 3.63 |

\* Measured with the ownership bonus described below switched on, which lowers the first row to 4.70.

What the tests don't show: that whole teams score more. Replaying past seasons (87 usable gameweeks), teams
picked with the new starts model scored about the same as with the old one (+0.1 a week, give or take 0.7).
Choosing captain and vice as a pair scored about 0.4 a week more (give or take 0.2).

Tried and left out: a club's recent goals, "it's his turn to start" in take-turns pairs, and a bonus for
players many managers own (`crowdTrust`). None improved predictions.

`scripts/backtest.mjs` goes back to each past gameweek, predicts it using only what was known before
the deadline, and compares that with what happened. Results are in
[docs/model-accuracy.md](docs/model-accuracy.md), updated monthly.

### Does following the advice pay off?

A one-off test in December 2026 (the test code isn't in this repo) had the planner manage teams through four
past seasons, with real prices, the budget, saved transfers and points hits, but no chips. Each season was
played from four different starting teams. Some gameweeks and injury flags are missing from the old data.

| Approach | Points per gameweek |
|---|---|
| Never making a transfer | 48.6 |
| Following the planner | 61.4 |

- "Never making a transfer" is a low bar, because injured players are never replaced. This doesn't show
  the planner beats a good manager.
- Points hits made no clear difference: never taking one scored 0.2 a week more, give or take 0.3.
- Changing the planner's settings (how far ahead it looks, the value of a saved transfer, bench weight)
  made no clear difference either. Two looked better at first, but not when retested on new starting
  teams, so the settings were left alone.

A single gameweek is mostly luck whatever you use.

## How the plan is made

The code is in `js/model/solver.js` and `js/model/gameplan.js`. The settings are in `config/weights.js`.

1. **Everything at once.** The next 6 gameweeks are written down as one big puzzle: which players to
   own, start and captain each week, within your budget, 3 per club, and your free transfers. A
   solver called HiGHS finds the best answer. (The technical name is mixed-integer linear programming,
   or MILP. It's the method the big FPL planning sites are known for.)
2. **What it adds up:** the starting XI's expected points, the captain's again, and 10% of the bench's.
   Later weeks count a bit less (`futureDiscount`) because they're less certain.
3. **Transfers and hits:** a hit costs 4 points and must win by at least 2 more (`hitMargin`), at most
   one a week. Saving a transfer has a small value too, up to the limit of 5.
4. **Chips:** a chip that runs out soon is tried in every week it could be used, and the best whole
   plan wins. Other chips are **held** until a double or blank gameweek makes them worth more
   (`chipHoldValue`). When FPL announces those, the plan changes by itself.
5. **Rivals:** if at least 60% of the rivals it follows own a player you don't, the site also works
   out the best plan that includes that player. If it's within 2 points over the 6 weeks
   (`coverMargin`), it uses it: that close, it's a coin toss, and it stops rivals pulling away.

**Estimates.** Free transfers come from your history: 1 a week up to 5, and a Wildcard or Free Hit week
keeps them without adding one. Selling prices are what you paid plus half of any rise, rounded down.

## Mini-league rivals

`scripts/fetch-data.mjs` downloads your leagues' tables, then rivals' latest teams and chips, after
every deadline and every 12 hours.
- **Which leagues:** the ids in `leagueIds` in `config/team.json`. A league's id is the number in its
  address on the FPL website.
- **Which rivals:** in leagues over 12 managers, the top 3 plus the managers ranked closest to you.
- **Privacy:** the repo is public, so managers' **real names are never saved**, only team names.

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
| **Before your first deadline** | Your squad isn't public yet, so My team suggests a **starting squad** for £100m, judged over the first 6 gameweeks. |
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
