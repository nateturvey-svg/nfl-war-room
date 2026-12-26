# NFL Predictor

Predicts every remaining NFL game, the playoff field and the Super Bowl from
current rosters, injuries and results. It never uses betting data.

Built on [Tejas Naik's NFL-Predictor](https://github.com/TejasNaik24/NFL-Predictor).
His app is unchanged in `original/`.

## The website

`site/` is a complete website: a recommended game plan and a GM prediction for every team, team needs, free agent and draft boards, 2027 cap room and deadlines,
game predictions with editable lineups, season odds, a matchup tool and a track record page. Refresh its numbers with:

```bash
python build_site.py
python -m http.server -d site      # then open http://localhost:8000
```

The workflow in `.github/workflows/site.yml` refreshes the boards and the site data on a schedule, or whenever
you press "Run workflow" on the Actions tab. It uses no accounts or keys. While this repository is private it saves
the new numbers here and publishes nothing. To host the site free on GitHub Pages, make the repository public, open
Settings > Pages and set the source to "GitHub Actions".

Everything in `data/boards/` that changes refreshes before each build. Each page is checked before it replaces
anything, so if a source fails, the last good copy stays and the status files say so.

| Command | What it refreshes | From |
|---|---|---|
| `python -m scout.draft_update` | Draft boards, declarations, traded picks, official draft order | ESPN, DraftTek, The Draft Room, Stick to the Model, Draftanomics, Wikipedia |
| `python -m scout.league_update` | `cap_<year>.json`: projected cap, room by team, tag, tender and option prices | Over The Cap |
| | `cap_<year>.json`: deadlines | NFL Football Operations calendar |
| | `gms.csv`: general managers and start years | Wikipedia |
| | `win_rates_<season>.json`: pass and run block, pass rush and run stop win rates | ESPN |

| When | How often | Why |
|---|---|---|
| Game days | Every five minutes in the 100 minutes before a kickoff (`gameday.yml`) | Looks for new inactive lists. A new one redoes that game's prediction and the season odds |
| September to April | Daily | Results, injuries, rosters |
| Thursdays in season | Afternoon too | Last injury news before the night game |
| January to April | Same daily run | General manager changes, cap news, tags, free agency, the draft |
| First week of May | Daily | End of the draft, fifth-year option deadline |
| Rest of May to August | Mondays and Thursdays | Late signings, trades and camp injuries |

The projected cap itself only moves when Over The Cap changes its own number. Notes you add to a general
manager's row in `gms.csv` stay until that team changes general managers.

## The team-building board

| File | Job |
|---|---|
| `scout/sources.py` | Downloads play-by-play, pressure, coverage, contract, trade and college data |
| `scout/value.py` | Basic price: what players get paid, from past contracts |
| `scout/market.py` | Realistic price: adds star extensions and next year's cap |
| `scout/gm.py` | How each general manager spends, trades, extends and overpays |
| `scout/cap.py` | Cap room, big hits, void charges, possible cuts and option years |
| `scout/plan.py` | Each team's best direction, and how sure it is; veterans to sell, coach odds and who stays in free agency |
| `site/advice.js` | Fit, realistic tags, the league-wide free agent market and the words of each plan. `node test_advice.mjs` checks it on the real data |
| `scout/form.py` | Hot streaks, new starters and who keeps the quarterback job |
| `scout/nfl.py` | Grades position groups and players, and projects next year's impact |
| `scout/college.py` | Rates draft prospects, adjusted for opponents, with games against top-30 teams |
| `scout/boards.py` | Averages the public draft boards |
| `scout/draft_update.py` | Refreshes the draft boards, declarations, traded picks and draft order |
| `scout/league_update.py` | Refreshes cap numbers, deadlines, general managers and win rates |
| `scout/history.py` | Rebuilds past seasons' player grades (`python -m scout.history`) |
| `scout/extras.py` | Scorecard, weekly changes, contracts and schedule for the extra pages, plus a snapshot each week in `data/snapshots/` |
| `scout/build.py` | Combines needs, free agents, prospects and draft order |
| `backtests/board.py` | Grades past signings, trades, prices and draft boards (`python -m backtests.board`) |

The last two test tools need past seasons in `data/history/`, which `scout/history.py` downloads. They are
too large to include here.

## The extra pages

Each lives in its own file in `site/features/` and joins the menu through `WR.addPage` in `site/app.js`.

| File | Page |
|---|---|
| `scorecard.js` | This season's picks against results and the betting favorite, and "What changed this week" on the first page |
| `whatif.js`, `sim.js` | Choose winners, replay the season, see the bracket and draft order. `sim.js` copies the rules in `engine/season.py` |
| `mock.js` | First-round mock with trades. `MOCK.run()` returns `picks: [{pick, team, player}]` |
| `gm.js`, `office.js` | Be the GM. `office.js` holds the cap, trade value and need sums |
| `players.js` | Search, compare and the watch list |

Betting lines appear only on the scorecard, for finished games. They go straight from the schedule file to
`site/data/extras.json` and never reach the model or its cache. Run the checks with `node test_features.js` and
`python -m pytest test_extras.py`. To rebuild an earlier week's snapshot: `python -m scout.extras --rebuild 15`.

## Run the Streamlit app

Needs Python 3.10 or newer.

```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

## Update it each week

Press **Update now** in the app, or run `python update.py`. It takes about a
minute. Good times are Tuesday (all results in) and Saturday (final injury reports).
On GitHub this runs by itself. `python -m engine.inactives` reads the inactive lists ESPN shows about
90 minutes before kickoff, and `python build_site.py --forecast` redoes the predictions with them.
The last prediction before each kickoff is kept in `data/predictions/` and never changed afterwards.
Each week's forecast is kept in `output/`, so you can see how the odds moved.

## How it works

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
| `engine/gameday.py` | Adjusts a prediction when you enter the real lineups |
| `engine/stakes.py` | Finds teams whose playoff seed is already locked |
| `engine/situations.py` | Recent form, head-to-head, byes, travel, games abroad (optional) |
| `backtests/win_model.py` | Checks forecasts made weeks ahead, season odds and scores (`python -m backtests.win_model`) |
| `backtests/outside_check.py` | Grades the finished forecast against betting favorites. The model never reads its output |
| `experiments.py` | Tests whether an extra factor improves predictions |
| `update.py` | Runs all of the above and writes `output/latest.json` |
| `app.py` | Shows the results |
| `test_engine.py` | Checks for leaks from the future, betting data and wrong seeding |

To add a factor: add it to `FEATURES` and `Ratings.team_features` in
`engine/features.py`, then run `python update.py`.

## Accuracy

Every season is predicted by a model trained only on earlier seasons.

- 66% of 1,361 games since 2022 (always picking the home team: 55%)
- 66% of 100 playoff games from the 2018-2025 seasons
- From what is known on a Tuesday (last week's roster and quarterback): 65.1% of 2,445 games since 2018, against 65.7% with the real starters
- Favorites given 70% or more in games 9+ weeks away were given 78% and won 66%. With the trim it is 74% and 75%
- Predicted margins miss by 10.0 points on average, total points by 10.6
- Outside check only: betting favorites won 66.3% of the same 2,445 games. In the 323 where the model disagreed, it was right 48% of the time
- Seeding logic matches all 36 wild-card matchups from 2020 to 2025

## Recent form and fatigue

The switch at the top of the app adds 11 factors: last-3-game form, head-to-head,
byes, travel, time zones and games abroad. It is off by default because none of them
reliably improved predictions on 2,443 games since 2018 (accuracy moved by about
0.1 points). Run `python experiments.py` to repeat the test.

## Other ideas tested

Player quality (expected pay, from contracts signed in earlier years) and preseason ratings
(from each year's opening roster) didn't improve predictions, so they are not in the model.
Real inactive lists helped a little and are: on 2,180 games since 2019, they picked 65.7% of winners against
65.3% with the injury report alone. That gap is small enough that some of it could be luck. Season-by-season results are on the app's
Tested ideas page. The code for those two rejected ideas is not included here.

These didn't clearly help either, so the 12 factors stay as they were: weighting injuries by position,
dropping the three weakest factors, better defensive numbers, division games, visiting fans, domes and weather, and late-season
motivation. Results are in `data/boards/win_tests.json` and on the site's Track record page.

## What changed from the original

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

## Data

[nflverse](https://github.com/nflverse/nflverse-data).
