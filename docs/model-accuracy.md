# Model accuracy

_Generated 1 January 2027 by `scripts/backtest.mjs`. Re-run any time; the "Model accuracy" Action also updates this monthly._

## Model accuracy: GW6–18 (3748 player-gameweeks)

**All regular players** (270+ minutes so far, everyone treated as fit):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.03 | 0.366 | 2.56 | 2.61 |
| Points per game | 2.45 | 0.214 | 3.25 | 2.61 |
| Recent form (last 4) | 2.26 | 0.263 | 2.79 | 2.61 |

**Only players who got on the pitch** (as if availability were known):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.15 | 0.233 | 2.81 | 3.26 |
| Points per game | 2.37 | 0.185 | 3.35 | 3.26 |
| Recent form (last 4) | 2.42 | 0.162 | 3.09 | 3.26 |

**Picking the top 20 each week:** average actual points of the 20 players each method rated highest:

| xP model | Points per game | Recent form |
|---|---|---|
| 4.88 | 3.65 | 3.94 |

**Calibration:** when the model predicts about X points, what actually happens on average:

| Predicted | Players | Avg predicted | Avg actual |
|---|---|---|---|
| 0–1 | 401 | 0.78 | 0.59 |
| 1–2 | 783 | 1.51 | 1.61 |
| 2–3 | 1150 | 2.55 | 2.68 |
| 3–4 | 1107 | 3.41 | 3.38 |
| 4–5 | 266 | 4.37 | 4.77 |
| 5–6 | 32 | 5.38 | 4.84 |

**By position:** average predicted vs actual (all regulars, and the highest predictions of 4.5+):

| Position | Players | Avg predicted | Avg actual | Correlation | 4.5+ predicted: count | avg predicted | avg actual | …of those who played: actual |
|---|---|---|---|---|---|---|---|---|
| GKP | 291 | 3.11 | 2.97 | 0.382 | 1 | 4.60 | 7.00 | 7.00 (1 of 1) |
| DEF | 1396 | 2.49 | 2.49 | 0.356 | 34 | 4.81 | 5.06 | 5.06 (34 of 34) |
| MID | 1711 | 2.47 | 2.56 | 0.353 | 51 | 5.01 | 4.43 | 4.61 (49 of 51) |
| FWD | 350 | 2.84 | 3.05 | 0.405 | 34 | 5.26 | 5.71 | 6.06 (32 of 34) |

**Captain picks for your squad** (points the captain scored, before doubling):

| GW | Model's captain | Pts | Your captain | Pts | Best starter |
|---|---|---|---|---|---|
| 6 | Gibbs-White | 2 | Haaland | 6 | 15 |
| 7 | Haaland | 13 | Haaland | 13 | 13 |
| 8 | Haaland | 8 | Haaland | 8 | 14 |
| 9 | Haaland | 2 | Haaland | 2 | 10 |
| 10 | Haaland | 2 | Haaland | 2 | 11 |
| 11 | Haaland | 2 | Haaland | 2 | 9 |
| 12 (bboost) | Isak | 2 | Isak | 2 | 10 |
| 13 | Isak | 2 | Isak | 2 | 10 |
| 14 | Hill | 1 | Calvert-Lewin | 13 | 13 |
| 15 | Gibbs-White | 2 | Gibbs-White | 2 | 20 |
| 16 | Groß | 8 | Groß | 8 | 14 |
| 17 | Gibbs-White | 2 | Calvert-Lewin | 2 | 10 |
| 18 (freehit) | Haaland | 2 | Haaland | 2 | 15 |
| **Total** | | **48** | | **64** | |
