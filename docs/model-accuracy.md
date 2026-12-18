# Model accuracy

_Generated 18 December 2026 by `scripts/backtest.mjs`. Re-run any time; the "Model accuracy" Action also updates this monthly._

## Model accuracy: GW6–15 (2719 player-gameweeks)

**All regular players** (270+ minutes so far, everyone treated as fit):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.19 | 0.306 | 2.79 | 2.67 |
| Points per game | 2.48 | 0.193 | 3.32 | 2.67 |
| Recent form (last 4) | 2.31 | 0.246 | 2.90 | 2.67 |

**Only players who got on the pitch** (as if availability were known):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.21 | 0.214 | 2.94 | 3.27 |
| Points per game | 2.39 | 0.166 | 3.42 | 3.27 |
| Recent form (last 4) | 2.45 | 0.148 | 3.17 | 3.27 |

**Picking the top 20 each week:** average actual points of the 20 players each method rated highest:

| xP model | Points per game | Recent form |
|---|---|---|
| 4.79 | 3.31 | 3.73 |

**Calibration:** when the model predicts about X points, what actually happens on average:

| Predicted | Players | Avg predicted | Avg actual |
|---|---|---|---|
| 0–1 | 108 | 0.78 | 1.00 |
| 1–2 | 529 | 1.58 | 1.69 |
| 2–3 | 845 | 2.52 | 2.24 |
| 3–4 | 985 | 3.47 | 3.30 |
| 4–5 | 235 | 4.35 | 4.30 |

**By position:** average predicted vs actual (all regulars, and the highest predictions of 4.5+):

| Position | Players | Avg predicted | Avg actual | Correlation | 4.5+ predicted: count | avg predicted | avg actual | …of those who played: actual |
|---|---|---|---|---|---|---|---|---|
| GKP | 222 | 3.27 | 3.04 | 0.365 | 1 | 4.57 | 7.00 | 7.00 (1 of 1) |
| DEF | 1022 | 2.68 | 2.56 | 0.287 | 22 | 4.73 | 4.91 | 4.91 (22 of 22) |
| MID | 1228 | 2.69 | 2.57 | 0.294 | 28 | 4.77 | 4.04 | 4.35 (26 of 28) |
| FWD | 247 | 3.24 | 3.29 | 0.310 | 32 | 4.95 | 5.13 | 5.29 (31 of 32) |

**Captain picks for your squad** (points the captain scored, before doubling):

| GW | Model's captain | Pts | Your captain | Pts | Best starter |
|---|---|---|---|---|---|
| 6 | Gibbs-White | 2 | Haaland | 6 | 15 |
| 7 | Haaland | 13 | Haaland | 13 | 13 |
| 8 | Haaland | 8 | Haaland | 8 | 14 |
| 9 | Haaland | 2 | Haaland | 2 | 10 |
| 10 | Haaland | 2 | Haaland | 2 | 11 |
| 11 | Haaland | 2 | Haaland | 2 | 9 |
| 12 (bboost) | Calvert-Lewin | 7 | Isak | 2 | 10 |
| 13 | Isak | 2 | Isak | 2 | 10 |
| 14 | Hill | 1 | Calvert-Lewin | 13 | 13 |
| 15 | Groß | 10 | Gibbs-White | 2 | 20 |
| **Total** | | **49** | | **52** | |
