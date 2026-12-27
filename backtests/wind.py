"""Does trimming expected points for wind help? python -m backtests.wind   (about a minute, downloads old forecasts)

Uses the forecast that was out 1, 2 and 3 days before each open-air game since 2024, the first season
Open-Meteo kept them for. outlook.WIND was set on the real kickoff winds of 2018-23, so these games are new to it.
"""
import json
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

from engine import data, features, model, outlook, wind
from engine.locks import kickoff

URL = "https://previous-runs-api.open-meteo.com/v1/forecast"
FIRST = 2024
LEADS = (1, 2, 3)


def forecasts(games):
    """One row per game: the forecast wind from each number of days before."""
    def season(job):
        (spot, _), d = job
        lat, lon = wind.PLACES[spot]
        end = (pd.Timestamp(d.gameday.max()) + pd.Timedelta(days=1)).date()
        names = {n: f"wind_speed_10m_previous_day{n}" for n in LEADS}
        q = {"latitude": lat, "longitude": lon, "start_date": d.gameday.min(), "end_date": end, "hourly": ",".join(names.values()),
             "wind_speed_unit": "mph", "timezone": "GMT"}
        hourly = wind._get(f"{URL}?{urllib.parse.urlencode(q)}")["hourly"]
        return [{"game_id": g.game_id, **{n: wind.during(hourly, kickoff(g.gameday, g.gametime), v) for n, v in names.items()}} for g in d.itertuples()]
    with ThreadPoolExecutor(4) as pool:
        return pd.DataFrame([r for rows in pool.map(season, games.groupby(["stadium_id", "season"])) for r in rows])


def main():
    tables = data.load()
    history, _ = features.build_history(tables)
    games = tables["games"]
    games = games[(games.season >= FIRST) & games.home_score.notna() & games.stadium_id.isin(wind.PLACES) & (games.location != "Neutral")]
    cols = [f"both_{c}" for c in outlook.TOTAL_COLS]
    bt = model.backtest(history, range(FIRST - 6, history.season.max() + 1))
    miss = []
    for s in range(FIRST, history.season.max() + 1):
        m = outlook.ScoreModel().fit(history[history.season < s], bt[bt.season < s])
        test = history[history.season == s]
        miss.append(test[["game_id", "season"]].assign(miss=test.total - m.total(test[cols].values)))
    d = pd.concat(miss).merge(forecasts(games), on="game_id")
    out = {}
    for n in LEADS:
        w = d[d[n] > outlook.CALM]
        after = (w.miss + w[n].map(outlook.wind_cost)).abs()
        gain = w.miss.abs() - after
        out[f"{n} days before"] = {"games": len(w), "below_expected": -w.miss.mean(), "miss_before": w.miss.abs().mean(), "miss_after": after.mean(),
                                   "gain": gain.mean(), "se": gain.std() / np.sqrt(len(w)), "by_season": gain.groupby(w.season).mean().round(2).to_dict()}
    return out


if __name__ == "__main__":
    print(json.dumps(main(), indent=1, default=lambda x: round(float(x), 3)))
