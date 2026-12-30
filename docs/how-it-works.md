# How it works

## Game predictions

For each game, the model takes the gap between the teams on 12 factors, multiplies
each by a learned weight, adds them up and converts the total to a win probability
(logistic regression). The rest of the season is then played out 10,000 times using
those probabilities, the NFL's tiebreakers and playoff reseeding.

Two things keep distant games honest. The strength gap between the teams shrinks 5.3% for every
week ahead, and each simulated season makes every team a bit better or worse than its ratings,
for the whole season. Both sizes were measured on past seasons.

| File | Job |
|---|---|
| `engine/data.py` | Downloads and trims the data; deletes betting columns |
| `engine/features.py` | Replays past games in order to rate every team before each kickoff |
| `engine/model.py` | Learns the weights, tests them on past seasons, ranks the factors |
| `engine/season.py` | Standings, tiebreakers, seeding and season simulation |
| `engine/outlook.py` | Trims confidence in distant games, and turns a win chance into a margin and score |
| `engine/rooting.py` | Splits the simulated seasons by who won each game, for "Who to root for" |
| `engine/wind.py` | Wind forecasts for the next three days, from Open-Meteo. They lower expected points, never the win chance |
| `engine/stakes.py` | Finds teams whose playoff seed is already locked |
| `engine/bracket.py` | Fills in one playoff bracket: real results, then the favorite. `engine/locks.py` freezes it at the first playoff kickoff |
| `engine/inactives.py` | Reads the inactive lists ESPN shows about 90 minutes before kickoff |
| `engine/locks.py` | Keeps the last prediction before each kickoff in `data/predictions/` and never changes it afterwards |
| `engine/forecast.py` | Runs all of the above to forecast the season |
| `backtests/win_model.py` | Checks forecasts made weeks ahead, season odds and scores (`python -m backtests.win_model`) |
| `backtests/rewind.py` | Replays every week since 2020 for "Rewind a season" (`python -m backtests.rewind`); run it once a year, after the Super Bowl |
| `backtests/wind.py` | Checks the wind trim on past forecasts (`python -m backtests.wind`) |
| `backtests/outside_check.py` | Grades the finished forecast against betting favorites. The model never reads its output |
| `backtests/live_model.py` | Trains and tests the in-game win chance (`python -m backtests.live_model`); run it once a year, after the season |
| `site/features/live.js` | Reads live scores in the visitor's browser and moves the win chances and season odds |
| `tests/test_engine.py` | Checks for leaks from the future, betting data and wrong seeding |

To add a factor: add it to `FEATURES` and `Ratings.team_features` in
`engine/features.py`, then run `python build_site.py --forecast`.

### Accuracy

Every season is predicted by a model trained only on earlier seasons.

- 66% of 1,361 games since 2022 (always picking the home team: 55%)
- 66% of 100 playoff games from the 2018-2025 seasons
- From what is known on a Tuesday (last week's roster and quarterback): 65.1% of 2,445 games since 2018, against 65.7% with the real starters
- Favorites given 70% or more in games 9+ weeks away were given 78% and won 66%. With the trim it is 74% and 75%
- Predicted margins miss by 10.0 points on average, total points by 10.6
- Wind trims expected points by 5.2 for every 10 mph above 10. Using the forecast from the day before, 134 windy games since 2024
  finished 3.9 points under the untrimmed total, and the trim cut the average miss from 9.5 to 9.2 points. The gain is about twice its standard error
- Outside check only: betting favorites won 66.3% of the same 2,445 games. In the 323 where the model disagreed, it was right 48% of the time
- Seeding logic matches all 36 wild-card matchups from 2020 to 2025

### Live games

While games are on, the This week page asks ESPN's free scoreboard for scores every 30 seconds, straight from
the visitor's browser. ESPN doesn't document that address, so it could change or stop; the page then keeps the
numbers from before kickoff. The feed also carries betting lines, which are never read.

The live win chance uses the chance before kickoff, the score, the clock, field position, down and timeouts. It is 120
small decision trees trained on every play since 2007 (overtime has its own four-number formula), averaged over nine
nearby pregame chances so that a small change moves it smoothly. A team that is ahead and can kneel out the clock gets
99.7%, which is how often such teams have won. The rest of the season is then replayed 4,000 times in the browser with
those chances. Tested on 1,364 games since 2022, each season predicted from earlier ones:

| | Live model | Team ahead | Pick before kickoff |
|---|---|---|---|
| After one quarter | 69.6% | 66.6% | 65.7% |
| At halftime | 75.7% | 74.3% | 65.7% |
| After three quarters | 80.9% | 80.9% | 65.7% |
| Five minutes left | 85.1% | 85.5% | 65.7% |

Only the first-quarter gain is clearly more than luck. After that the model's use is in how safe a lead is. It runs
slightly too sure of middling leads: chances near 85% came in 83% of the time, and chances near 96% came in 96%.

Injuries during a game come from ESPN's play descriptions, for every position. A hurt player is listed until he is
announced back or appears in a later play. A new quarterback counts once he has thrown, and anyone else after missing 10
minutes of game time. The chance before kickoff is then redone with the pregame model's own weights for quarterbacks and
missing snaps. Replaying 2,294 games since 2018 (`python -m backtests.live_injuries`), this was 0.4 thousandths of log
loss better per game, give or take 0.7, so the gain could be luck. Counting players as soon as they were hurt came out
0.8 worse, give or take 0.5, because many come back. It is in because Nate asked for it and it showed no harm.

Live numbers are only for watching. They are never saved or scored. The pick saved before kickoff in
`data/predictions/` stays on the game's card beside the live number, and it is the only one Track record counts.

### Ideas that were tested

Recent form and fatigue: 11 factors for last-3-game form, head-to-head, byes, travel, time zones and games abroad.
Together they moved accuracy by about 0.1 to 0.3 points on 2,444 games since 2018, no more than luck would.

Player quality (expected pay, from contracts signed in earlier years) and preseason ratings
(from each year's opening roster) didn't improve predictions, so they are not in the model.
Real inactive lists helped a little and are: on 2,180 games since 2019, they picked 65.7% of winners against
65.3% with the injury report alone. That gap is small enough that some of it could be luck.

These didn't clearly help either, so the 12 factors stay as they were: weighting injuries by position,
dropping the three weakest factors, better defensive numbers, division games, visiting fans, domes and weather, wind by playing style, and late-season
motivation. The code for rejected ideas isn't kept. Results are in `data/boards/win_tests.json` and on the site's Track record page.

## The team-building board

| File | Job |
|---|---|
| `scout/sources.py` | Downloads play-by-play, pressure, coverage, contract, trade and college data |
| `scout/value.py` | Basic price: what players get paid, from past contracts |
| `scout/market.py` | Realistic price: adds star extensions and next year's cap |
| `scout/gm.py` | How each general manager spends, trades, extends and overpays |
| `scout/cap.py` | Cap room, big hits, void charges, possible cuts and option years |
| `scout/plan.py` | Each team's best direction, and how sure it is; veterans to sell, coach odds and who stays in free agency |
| `site/advice.js` | Fit, realistic tags, the league-wide free agent market, the draft forecast and the words of each plan. `node tests/test_advice.mjs` checks it on the real data |
| `scout/form.py` | Hot streaks, new starters and who keeps the quarterback job |
| `scout/nfl.py` | Grades position groups and players, and projects next year's impact |
| `scout/college.py` | Rates draft prospects, adjusted for opponents, with games against top-30 teams |
| `scout/boards.py` | Averages the public draft boards |
| `scout/draft_update.py` | Refreshes the draft boards, declarations, traded picks and draft order |
| `scout/league_update.py` | Refreshes cap numbers, deadlines, general managers and win rates |
| `scout/history.py` | Rebuilds past seasons' player grades (`python -m scout.history`) |
| `scout/coaches.py` | Head coach and GM market: joins the reports in `data/boards/coach_market.json` (kept by hand, each with a link) to today's job holders and head coaching records. `site/features/coaches.js` works out the fits |
| `backtests/coaches.py` | Tests whether changing coaches helps, and whether experienced hires do better (`python -m backtests.coaches`) |
| `scout/narratives.py` | What the media is saying about each team, from `data/boards/narratives.json` (kept by hand, each with a link). `site/features/narratives.js` tests each claim against the site's ranks. Claims are hidden three weeks after they were last checked |
| `backtests/close_games.py` | Tests whether a good record in close games carries over to the next season (`python -m backtests.close_games`) |
| `scout/extras.py` | Scorecard, weekly changes, contracts and schedule for the extra pages, plus a snapshot each week in `data/snapshots/` |
| `scout/build.py` | Combines needs, free agents, prospects and draft order. The order is today's standings with the NFL's draft tiebreakers (easier schedule first, and equal records take turns each round), the forecast's before every team has played 9 games, and the league's own once it is out |
| `backtests/board.py` | Grades past signings, trades, prices and draft boards (`python -m backtests.board`) |

`scout/history.py` and `backtests/board.py` need past seasons in `data/history/`, which `python -m scout.history` downloads.
They are too large to include here.

## The extra pages

Each lives in its own file in `site/features/` and joins the menu through `WR.addPage` in `site/app.js`.

| File | Page |
|---|---|
| `scorecard.js` | This season's picks against results and the betting favorite, this week's finished games, and what changed for each team since last week |
| `rewind.js` | Rewind a season, on the Track record page: any week since 2020, worked out afterwards and kept apart from saved picks |
| `whatif.js`, `sim.js` | Choose winners, replay the season, see the bracket and draft order. `sim.js` copies the rules in `engine/season.py` |
| `rooting.js` | Who to root for, on This week. The numbers come from `engine/rooting.py` |
| `mock.js` | First-round mock, inside the Draft page. Its likeliest version is the forecast in `advice.js`; trades appear when you shuffle or make one. `MOCK.run()` returns `picks: [{pick, team, player}]` |
| `gm.js`, `office.js` | Be the GM. `office.js` holds the cap, trade value and need sums |
| `players.js` | Search, compare and the watch list |
| `links.js` | Turns team and player names into links and makes long tables sortable, on every page |

Betting lines appear only on the scorecard, for finished games. They go straight from the schedule file to
`site/data/extras.json` and never reach the model or its cache. Run the checks with `node tests/test_features.js` and
`python -m pytest tests/test_extras.py`. To rebuild an earlier week's snapshot: `python -m scout.extras --rebuild 15`.

## One draft forecast

`draftOdds()` in `site/advice.js` plays the draft out 200 times. Before each run every player's stock moves at random, by
an amount set so that players land about as far from their rank as they have since 2011 (`tests/test_features.js` checks
this). Each team then weighs the board first and its needs second. Every page uses these runs: the chance a player is
still there, the likeliest mock, and the picks in each plan. The mix of the two was set by hand, not learned from past
drafts, so treat single percentages as rough.

## Where the numbers come from

Scores, rosters, injuries, snaps, contracts and play-by-play come from [nflverse](https://github.com/nflverse/nflverse-data),
and college stats from [sportsdataverse](https://github.com/sportsdataverse/sportsdataverse-data).

Everything in `data/boards/` that changes refreshes before each build. Each page is checked before it replaces
anything, so if a source fails, the last good copy stays and the status files say so.

| Command | What it refreshes | From |
|---|---|---|
| `python -m scout.draft_update` | Draft boards, declarations, traded picks, official draft order | ESPN, DraftTek, The Draft Room, Stick to the Model, Draftanomics, Wikipedia |
| `python -m scout.league_update` | `cap_<year>.json`: projected cap, room by team, tag, tender and option prices | Over The Cap |
| | `cap_<year>.json`: deadlines | NFL Football Operations calendar |
| | `gms.csv`: general managers and start years | Wikipedia |
| | `win_rates_<season>.json`: pass and run block, pass rush and run stop win rates | ESPN |

The projected cap itself only moves when Over The Cap changes its own number. Notes you add to a general
manager's row in `gms.csv` stay until that team changes general managers.

## What changed from the original app

The first version was [Tejas Naik's NFL-Predictor](https://github.com/TejasNaik24/NFL-Predictor).

| Original | Now |
|---|---|
| Added passing *and* receiving touchdowns, counting each pass TD twice; this named the wrong winner in 16% of games | Real final scores |
| `point_diff` was total points minus average points, with no points allowed | Margin of victory, adjusted for opponent |
| Training Elo included the playoff games being predicted | Ratings are read before each kickoff |
| Rams, Chargers and Raiders always got a default Elo (looked up under old city codes) | One code per franchise |
| Trained on playoff games only | Trained on every game since 2016 |
| Fixed to the last completed season | Current season, refreshed on demand |
| No rosters, injuries, quarterbacks, home field or rest | All included |
| Seeds ranked by model probability | NFL standings and tiebreakers |
