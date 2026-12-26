"""Does an extra factor make predictions better? python experiments.py

Every season is predicted by a model trained only on earlier seasons, once with
the standard factors and once with the extra ones added.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from engine import data, features, model
from engine.situations import FACTORS

GROUPS = {
    "Recent form (all three)": ["form_margin", "form_wins", "form_surprise"],
    "All fatigue factors": ["since_bye", "after_bye", "trip", "miles3", "zones", "road3", "abroad"],
    "Everything": list(FACTORS),
}


def fit(h, cols):
    h = h[h.margin != 0]
    X = h[cols].values
    scale = np.sqrt((X ** 2).mean(0))
    scale[scale == 0] = 1
    c = LogisticRegression(C=model.C, fit_intercept=False, max_iter=1000).fit(X / scale, h.margin > 0).coef_[0]
    return c / scale, scale


def walk(history, cols, seasons):
    out = []
    for s in seasons:
        t = history[(history.season == s) & (history.margin != 0)]
        w, _ = fit(history[history.season < s], cols)
        out.append(pd.Series(1 / (1 + np.exp(-t[cols].values @ w)), index=t.index))
    return pd.concat(out)


def run(history, seasons=range(2018, 2027), boots=300):
    base = walk(history, model.COLS, seasons)
    won = (history.margin.loc[base.index] > 0).astype(int)
    season = history.season.loc[base.index]
    loss = lambda p: -(won * np.log(p) + (1 - won) * np.log(1 - p))
    rng = np.random.default_rng(0)
    rows = []
    for name, extra in [*((v[0], [k]) for k, v in FACTORS.items()), *GROUPS.items()]:
        cols = model.COLS + extra
        p = walk(history, cols, seasons)
        gain = loss(base) - loss(p)  # positive: the extra factor helped
        row = {"test": name, "factors": extra, "games": len(p),
               "gain": gain.mean() * 1000, "margin": 1.645 * gain.std() / len(gain) ** .5 * 1000,
               "gain_2018_21": gain[season < 2022].mean() * 1000, "gain_2022_on": gain[season >= 2022].mean() * 1000,
               "accuracy_before": ((base > .5) == won).mean(), "accuracy_after": ((p > .5) == won).mean(),
               "avg_shift": (p - base).abs().mean() * 100, "max_shift": (p - base).abs().max() * 100}
        if len(extra) == 1:
            w, sc = fit(history, cols)
            draws = [fit(history.sample(frac=1, replace=True, random_state=int(rng.integers(1e9))), cols)[0][-1] * sc[-1] for _ in range(boots)]
            pts = lambda e: 100 * (1 / (1 + np.exp(-e)) - .5)
            row |= {"edge_pts": pts(w[-1] * sc[-1]), "low": pts(np.quantile(draws, .05)), "high": pts(np.quantile(draws, .95)),
                    "typical_gap": sc[-1], "nonzero": float((history[extra[0]] != 0).mean())}
        rows.append(row)
    return pd.DataFrame(rows)


if __name__ == "__main__":
    history, _ = features.build_history(data.load())
    r = run(history)
    Path("output/experiments.json").write_text(json.dumps(json.loads(r.to_json(orient="records")), indent=1))
    pd.set_option("display.width", 250, "display.max_columns", 30)
    print(r.drop(columns="factors").round(3).to_string(index=False))
