"""A past week may only use what was known before it."""
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from backtests import rewind, win_model
from engine import data, features


@pytest.mark.parametrize("season,week", [(2023, 10)])
def test_later_results_change_nothing(season, week):
    t = dict(data.load())
    history, _ = features.build_history(t)
    before = history[history.season < season]
    g = t["games"]
    now = (g.season == season) & (g.week == week)
    g = g[(g.season < season) | ((g.season == season) & (g.week <= week))].copy()
    g.loc[now[g.index], ["home_score", "away_score"]] = [1, 0]     # made-up results for the week itself
    t["games"] = g
    for name in ("team", "qb", "snaps", "roster", "injuries"):
        x = t[name]
        t[name] = x[(x.season < season) | ((x.season == season) & (x.week < week))]
    _, d = win_model.freeze(t, pd.concat([before, before.tail(1).assign(season=season)]))
    got = rewind.picks(d, season)[week]
    saved = json.loads((Path(rewind.OUT)).read_text())[str(season)]["weeks"][str(week)]["games"]
    assert [x[:2] for x in got] == [x[:2] for x in saved]
    assert np.allclose([x[2] for x in got], [x[2] for x in saved], atol=.002)
