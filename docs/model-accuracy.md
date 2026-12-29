# Model accuracy

_Generated 29 December 2026 by `scripts/backtest.mjs`. Re-run any time; the "Model accuracy" Action also updates this monthly._

## Model accuracy: GW6–17 (3400 player-gameweeks)

**All regular players** (270+ minutes so far, everyone treated as fit):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.04 | 0.362 | 2.58 | 2.63 |
| Points per game | 2.45 | 0.211 | 3.27 | 2.63 |
| Recent form (last 4) | 2.26 | 0.262 | 2.82 | 2.63 |

**Only players who got on the pitch** (as if availability were known):

| Method | Avg error (pts) ↓ | Correlation ↑ | Avg predicted | Avg actual |
|---|---|---|---|---|
| **xP model** | 2.15 | 0.230 | 2.82 | 3.26 |
| Points per game | 2.36 | 0.185 | 3.37 | 3.26 |
| Recent form (last 4) | 2.41 | 0.163 | 3.11 | 3.26 |

**Picking the top 20 each week:** average actual points of the 20 players each method rated highest:

| xP model | Points per game | Recent form |
|---|---|---|
| 4.77 | 3.63 | 3.98 |

**Calibration:** when the model predicts about X points, what actually happens on average:

| Predicted | Players | Avg predicted | Avg actual |
|---|---|---|---|
| 0–1 | 349 | 0.78 | 0.59 |
| 1–2 | 701 | 1.51 | 1.60 |
| 2–3 | 1041 | 2.55 | 2.68 |
| 3–4 | 1025 | 3.41 | 3.39 |
| 4–5 | 245 | 4.38 | 4.64 |
| 5–6 | 32 | 5.38 | 4.84 |

**By position:** average predicted vs actual (all regulars, and the highest predictions of 4.5+):

| Position | Players | Avg predicted | Avg actual | Correlation | 4.5+ predicted: count | avg predicted | avg actual | …of those who played: actual |
|---|---|---|---|---|---|---|---|---|
| GKP | 268 | 3.12 | 2.99 | 0.382 | 1 | 4.60 | 7.00 | 7.00 (1 of 1) |
| DEF | 1269 | 2.51 | 2.54 | 0.355 | 34 | 4.81 | 5.06 | 5.06 (34 of 34) |
| MID | 1548 | 2.49 | 2.54 | 0.344 | 50 | 4.99 | 4.36 | 4.54 (48 of 50) |
| FWD | 315 | 2.87 | 3.13 | 0.398 | 33 | 5.23 | 5.82 | 6.19 (31 of 33) |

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
| **Total** | | **46** | | **62** | |
