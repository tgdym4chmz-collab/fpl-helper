# Model accuracy

_Generated 17 December 2026 by `scripts/backtest.mjs`. Re-run any time; the "Model accuracy" Action also updates this monthly._

## Model accuracy: GW6–15 (2719 player-gameweeks)

**All regular players** (270+ minutes so far, everyone treated as fit):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.20 | 0.299 | 2.81 | 2.67 |
| Points per game | 2.48 | 0.193 | 3.32 | 2.67 |
| Recent form (last 4) | 2.31 | 0.246 | 2.90 | 2.67 |

**Only players who got on the pitch** (as if availability were known):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.22 | 0.212 | 2.97 | 3.27 |
| Points per game | 2.39 | 0.166 | 3.42 | 3.27 |
| Recent form (last 4) | 2.45 | 0.148 | 3.17 | 3.27 |

**Picking the top 20 each week:** average actual points of the 20 players each method rated highest:

| xP model | Points per game | Recent form |
|---|---|---|
| 4.42 | 3.31 | 3.73 |

**Calibration:** when the model predicts about X points, what actually happens on average:

| Predicted | Players | Avg predicted | Avg actual |
|---|---|---|---|
| 0–1 | 121 | 0.79 | 1.08 |
| 1–2 | 561 | 1.59 | 1.74 |
| 2–3 | 832 | 2.52 | 2.27 |
| 3–4 | 864 | 3.47 | 3.27 |
| 4–5 | 281 | 4.38 | 4.24 |
| 5–6 | 53 | 5.34 | 3.92 |

**By position:** average predicted vs actual (all regulars, and the highest predictions of 4.5+):

| Position | Players | Avg predicted | Avg actual | Correlation | 4.5+ predicted: count | avg predicted | avg actual | …of those who played: actual |
|---|---|---|---|---|---|---|---|---|
| GKP | 222 | 3.29 | 3.04 | 0.359 | 7 | 4.60 | 5.57 | 5.57 (7 of 7) |
| DEF | 1022 | 2.71 | 2.56 | 0.285 | 49 | 4.82 | 4.59 | 4.69 (48 of 49) |
| MID | 1228 | 2.71 | 2.57 | 0.289 | 52 | 4.98 | 3.98 | 4.40 (47 of 52) |
| FWD | 247 | 3.31 | 3.29 | 0.282 | 50 | 5.27 | 4.54 | 4.73 (48 of 50) |

**Captain picks for your squad** (points the captain scored, before doubling):

| GW | Model's captain | Pts | Your captain | Pts | Best starter |
|---|---|---|---|---|---|
| 6 | Haaland | 6 | Haaland | 6 | 15 |
| 7 | Haaland | 13 | Haaland | 13 | 13 |
| 8 | Haaland | 8 | Haaland | 8 | 14 |
| 9 | Haaland | 2 | Haaland | 2 | 10 |
| 10 | Haaland | 2 | Haaland | 2 | 11 |
| 11 | Haaland | 2 | Haaland | 2 | 9 |
| 12 (bboost) | De Cuyper | 2 | Isak | 2 | 10 |
| 13 | Isak | 2 | Isak | 2 | 10 |
| 14 | Hill | 1 | Calvert-Lewin | 13 | 13 |
| 15 | De Cuyper | 2 | Gibbs-White | 2 | 20 |
| **Total** | | **40** | | **52** | |
