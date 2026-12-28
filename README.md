# NFL war room

A free NFL site that predicts every remaining game, the playoff field and the Super Bowl, and gives each team a draft
and free agency plan. **[Open the site](https://nateturvey-svg.github.io/nfl-war-room/)**

It works from current rosters, injuries and results, and never uses betting odds to make a prediction. It started from
[Tejas Naik's NFL-Predictor](https://github.com/TejasNaik24/NFL-Predictor).

![The war room's Needs page, with the Jets' position groups drawn on a field and coloured by how badly each needs help](docs/needs.png)

## Why I built it

I wanted to play around with Claude Projects, and to try building and improving a model myself, including how the
weights inside one work. It seemed like a very cool side project in stat analysis.

I don't have an extensive computer science background, so Claude did most of the coding and website building. The
creative decisions and overall choices were mine.

## How good is it?

Every past season is predicted by a model trained only on earlier seasons.

- It picked 66% of 1,361 games since 2022. Always picking the home team gets 55%.
- Betting favorites, checked afterwards and never shown to the model, won 66.3% of 2,445 games since 2018. The model got 65.7% of the same games.

[How it works](docs/how-it-works.md) explains the model, the tests and the ideas that didn't help.

## What's here

| Folder | What it holds |
|---|---|
| `site/` | The website. Plain HTML, CSS and JavaScript, plus the numbers it shows in `site/data/` |
| `engine/` | Game predictions, season odds, inactive lists and saved predictions |
| `scout/` | Team needs, prices, free agents, draft prospects, cap room and each team's plan |
| `backtests/` | Tests of the predictions and the board on past seasons |
| `tests/` | Checks that run before every update |
| `data/` | Downloaded stats, draft boards, inactive lists, and predictions saved before kickoff |
| `docs/` | How it works, and what each file does |

`build_site.py` refreshes everything. `check_site.py` looks the new numbers over before they are saved.

## Run it yourself

Needs Python 3.10 or newer, and Node for two of the checks.

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt pytest
python build_site.py                 # add --offline to use the data already here, or --forecast for predictions only
python -m http.server -d site        # then open http://localhost:8000
```

Run the checks with:

```bash
python -m pytest
node tests/test_advice.mjs
node tests/test_features.js
```

## Updates

GitHub Actions keeps the site current, with no accounts or keys. Anything merged to `main` is published too.

| When | How often | Why |
|---|---|---|
| Game days | Every five minutes in the 100 minutes before a kickoff (`gameday.yml`) | Looks for new inactive lists. A new one redoes the predictions and season odds |
| After each game | Within minutes of the final score reaching the free data (`gameday.yml`) | The record, predictions and season odds |
| September to April | Daily (`site.yml`) | Results, injuries, rosters, then general manager changes, cap news, free agency and the draft |
| Thursdays in season | Afternoon too | Last injury news before the night game |
| First week of May | Daily | End of the draft, fifth-year option deadline |
| Rest of May to August | Mondays and Thursdays | Late signings, trades and camp injuries |

If a source fails or a number looks wrong, the last good copy stays.

## Data

Most of it comes from [nflverse](https://github.com/nflverse/nflverse-data) and
[sportsdataverse](https://github.com/sportsdataverse/sportsdataverse-data).
[Where the numbers come from](docs/how-it-works.md#where-the-numbers-come-from) lists the rest.

## License

The code is under the [MIT license](LICENSE). That doesn't cover Tejas Naik's original app, which is in this repo's early
commits, or the downloaded data, which belongs to its sources.
