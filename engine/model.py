"""The win-probability model: one weight per factor, learned from past games.

    log-odds(home wins) = w1 * elo_gap + w2 * passing_gap + ... + w11 * home

It is a logistic regression with no intercept, so swapping the two teams gives
exactly the mirrored probability, and every prediction splits into factors.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from .features import FEATURES
from .situations import FACTORS

COLS = list(FEATURES)
EXTRA_COLS = COLS + list(FACTORS)    # the optional form-and-fatigue version
C = 0.03             # regularisation strength, chosen on 2018-21
TEST_FROM = 2022     # seasons never used for choosing settings


class WinModel:
    def __init__(self, cols=COLS):
        self.cols = list(cols)

    def fit(self, X, y):
        X = np.asarray(X, float)
        self.scale = np.sqrt((X ** 2).mean(axis=0))    # a "typical" gap in each factor
        self.scale[self.scale == 0] = 1
        clf = LogisticRegression(C=C, fit_intercept=False, max_iter=1000).fit(X / self.scale, y)
        self.coef = clf.coef_[0] / self.scale           # log-odds per raw unit
        return self

    def prob(self, X):
        return 1 / (1 + np.exp(-np.asarray(X, float) @ self.coef))

    def explain(self, x):
        """Factor -> push toward the home team, in log-odds. They sum to the prediction."""
        return {c: float(x[c] * w) for c, w in zip(self.cols, self.coef)}

    def save(self, path):
        Path(path).write_text(json.dumps({"features": self.cols, "coef": self.coef.tolist(), "scale": self.scale.tolist()}, indent=1))

    @classmethod
    def load(cls, path):
        d = json.loads(Path(path).read_text())
        m = cls(d["features"])
        m.coef, m.scale = np.array(d["coef"]), np.array(d["scale"])
        return m


def _xy(h, cols=COLS):
    h = h[h.margin != 0]
    return h[cols].values, (h.margin > 0).astype(int).values


def train(history, cols=COLS):
    return WinModel(cols).fit(*_xy(history, cols))


def log_loss(y, p):
    return float(-np.mean(np.where(y == 1, np.log(p), np.log(1 - p))))


def backtest(history, seasons):
    """Predict each season with a model trained only on earlier seasons."""
    out = []
    for s in seasons:
        test = history[(history.season == s) & (history.margin != 0)]
        if test.empty:
            continue
        p = train(history[history.season < s]).prob(test[COLS])
        out.append(test.assign(prob=p, home_won=(test.margin > 0).astype(int)))
    return pd.concat(out, ignore_index=True)


def score(bt):
    return {"games": len(bt), "accuracy": float(((bt.prob > 0.5) == bt.home_won).mean()),
            "log_loss": log_loss(bt.home_won.values, bt.prob.values), "brier": float(((bt.prob - bt.home_won) ** 2).mean())}


def importance(history, model, bt, boots=200, seed=0):
    """How heavily each factor weighs, and how much predictions suffer without it."""
    rng = np.random.default_rng(seed)
    X, y = _xy(history)
    draws = []
    for _ in range(boots):
        i = rng.integers(0, len(y), len(y))
        m = WinModel().fit(X[i], y[i])
        draws.append(m.coef * model.scale)
    draws = np.array(draws)
    effect = model.coef * model.scale
    # Points of win probability a typical edge adds to an otherwise even game.
    pts = lambda e: 100 * (1 / (1 + np.exp(-e)) - 0.5)
    rows = []
    y_bt, base = bt.home_won.values, log_loss(bt.home_won.values, bt.prob.values)
    for j, c in enumerate(COLS):
        # Shuffle one factor between games (per season model) and see how much worse the forecasts get.
        worse = []
        for _ in range(20):
            p = np.empty(len(bt))
            for s, idx in bt.groupby("season").indices.items():
                Xs = bt.iloc[idx][COLS].values.copy()
                Xs[:, j] = rng.permutation(Xs[:, j]) if c != "home" else 0
                p[idx] = _season_model(history, s).prob(Xs)
            worse.append(log_loss(y_bt, p) - base)
            if c == "home":
                break
        rows.append({"factor": c, "label": FEATURES[c][0], "meaning": FEATURES[c][1],
                     "share": abs(effect[j]) / np.abs(effect).sum() * 100, "edge_pts": pts(effect[j]),
                     "low": pts(np.quantile(draws[:, j], .05)), "high": pts(np.quantile(draws[:, j], .95)),
                     "worse_without": float(np.mean(worse)) * 1000})
    _MODELS.clear()
    return pd.DataFrame(rows).sort_values("share", ascending=False).reset_index(drop=True)


_MODELS = {}


def _season_model(history, s):
    if s not in _MODELS:
        _MODELS[s] = train(history[history.season < s])
    return _MODELS[s]
