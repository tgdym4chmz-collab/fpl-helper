# FPL Helper

A personal Fantasy Premier League helper. It loads my team from the public FPL API and
helps with transfers, starting XI, captain and chips each gameweek. It's for personal,
non-commercial use, and it isn't affiliated with the Premier League.

**It never uses an FPL password or email.** It only reads public data that anyone can see
using a team ID.

## What it does (version 1)

| Tab | What it shows | Status |
|---|---|---|
| Squad | Your 15 players, with price, form, next 5 fixtures, injury news and chips left | ✅ Built |
| Fixtures | A colour-coded difficulty grid for the next 3, 6 or 8 gameweeks, sorted easiest first, with blank and double gameweeks | ✅ Built |
| Lineup | Best XI, bench order, captain and vice-captain, with reasons | Stage 3 |
| Transfers | Who to sell and buy, points hits, roll or use | Stage 4 |
| Chips | The best gameweek for each chip you have left | Stage 5 |

The header always shows the time left until the next deadline and when the data was last updated.

## How it works

```
FPL public API ──► GitHub Action (every hour, only downloads when due) ──► data/*.json ──► website (GitHub Pages)
```

1. `.github/workflows/fetch-data.yml` runs `scripts/fetch-data.mjs` on GitHub's servers.
   It downloads only when it's worth it:
   - every 6 hours normally
   - every hour in the 24 hours before a deadline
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
| `config/team.json` | Your team ID |
| `scripts/fetch-data.mjs` | Downloads the data |
| `scripts/lib/` | Helpers for trimming the data and the download timetable |
| `js/model/` | The rules and maths, used by both the site and the tests |
| `js/views/` | One file per tab |
| `data/` | Saved data. **Don't edit by hand**: the Action overwrites it |
| `tests/` | Automatic checks of the rules |

### FPL API endpoints used (checked working December 2026)

- `bootstrap-static/`: players, teams, gameweeks, deadlines, this season's chip rules and scoring
- `fixtures/`: all fixtures and difficulty ratings
- `event/{gw}/live/`: per-player stats for each recent gameweek
- `entry/{id}/`, `entry/{id}/history/`, `entry/{id}/transfers/` and `entry/{id}/event/{gw}/picks/`: your team

The private `my-team/` endpoint needs a login, so the site **estimates** free transfers and
selling prices instead. You'll be able to correct these on the site.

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

## Later: full-season planner (not built yet)

The plan for next season is to add:
- a starting squad builder
- fixture planning across more than 6 gameweeks
- a season-long chip strategy

The points model already works for any range of gameweeks, so this mainly means adding new screens.
