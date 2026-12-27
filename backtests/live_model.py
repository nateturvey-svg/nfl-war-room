"""The in-game win chance: train it, test it, save it. python -m backtests.live_model   (about 3 minutes with downloads)

Learns from every play since 2007 what a score, a clock, a field position and a pregame forecast are worth
together. Each season since 2018 is predicted by a model trained only on earlier seasons. The final model goes to
site/data/live_model.json, which site/features/live.js reads. Results go to data/boards/live_tests.json.

The play-by-play files carry win chances built on point spreads. Those columns are never read.
"""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

os.environ.setdefault("OMP_NUM_THREADS", "1")   # one season per process is quicker than sharing each fit

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression

from engine import data, features, model

ROOT = data.CACHE.parent
HISTORY = ROOT / "history"          # not saved in the repository
OUT = ROOT.parent / "site" / "data" / "live_model.json"
TESTS = ROOT / "boards" / "live_tests.json"
FIRST = 2007                        # the season before only warms up the ratings
TEST = range(2018, 2027)
REPORT = 2022                       # the settings were chosen by looking at these seasons too, so gains are a little flattering
COLS = ["margin", "left", "pre", "yards", "down", "togo", "timeouts", "their_timeouts", "edge", "half_left"]
RISES = {"margin": 1, "pre": 1, "edge": 1, "timeouts": 1, "their_timeouts": -1, "yards": -1}   # directions the model may not get wrong
KICKOFF = 68                        # yards to go for a team about to receive a kickoff
KNEEL = .997                        # how often a team that can kneel out the clock with a lead has won (see report)
STEPS = [round(-.4 + .1 * i, 1) for i in range(9)]   # log-odds around the pregame chance
MOMENTS = [("After one quarter", 2700), ("At halftime", 1800), ("After three quarters", 900), ("Five minutes left", 300)]
RAW = ["game_id", "season", "week", "qtr", "down", "ydstogo", "yardline_100", "half_seconds_remaining", "game_seconds_remaining",
       "posteam", "home_team", "away_team", "score_differential", "posteam_timeouts_remaining", "defteam_timeouts_remaining",
       "kickoff_attempt", "home_score", "away_score", "location"]


def season_plays(y):
    f = HISTORY / f"plays_{y}.parquet"
    if not f.exists() or y == TEST[-1]:
        HISTORY.mkdir(parents=True, exist_ok=True)
        raw = HISTORY / f"raw_{y}.parquet"
        raw.write_bytes(data._download(f"pbp/play_by_play_{y}.parquet"))
        pd.read_parquet(raw, columns=RAW).to_parquet(f, index=False)
        raw.unlink()
    return pd.read_parquet(f)


def simple_forecasts(games):
    """A plain Elo forecast for seasons the full model can't cover."""
    elo, season, gap = {}, None, []
    for g in games.itertuples():
        if g.season != season:
            elo, season = {t: 1500 + (e - 1500) * .67 for t, e in elo.items()}, g.season
        h, a, m = elo.get(g.home_team, 1500), elo.get(g.away_team, 1500), g.home_score - g.away_score
        gap.append((h - a) / 100)
        k = 20 * np.log(abs(m) + 1) * ((m > 0) + .5 * (m == 0) - 1 / (1 + 10 ** (-(h - a + 45) / 400)))
        elo[g.home_team], elo[g.away_team] = h + k, a - k
    x = np.c_[gap, games.location != "Neutral"].astype(float)
    use = (games.season < TEST[0]) & (games.home_score != games.away_score)
    return LogisticRegression(fit_intercept=False, C=1e6).fit(x[use], (games.home_score > games.away_score)[use]).predict_proba(x)[:, 1]


def load():
    with ThreadPoolExecutor(4) as pool:
        d = pd.concat(pool.map(season_plays, range(FIRST - 1, TEST[-1] + 1)), ignore_index=True)
    for c in ("posteam", "home_team", "away_team"):
        d[c] = d[c].replace(data.FRANCHISE)
    d = d.dropna(subset=["home_score", "posteam", "score_differential"])
    games = d.drop_duplicates("game_id").sort_values(["season", "week", "game_id"])
    history, _ = features.build_history(data.load())
    ours = model.backtest(history, TEST).set_index("game_id").prob          # forecasts that had not seen the season
    games["prob"] = games.game_id.map(ours).fillna(pd.Series(simple_forecasts(games), games.index))
    games = games[(games.home_score != games.away_score) & (games.season >= FIRST)]
    d = d.merge(games[["game_id", "prob"]], on="game_id")
    s = np.where(d.posteam == d.home_team, 1, -1)
    kick = (d.kickoff_attempt == 1) | d.yardline_100.isna()
    d = d.assign(side=s, won=((d.home_score - d.away_score) * s > 0).astype(int), pre=np.log(d.prob / (1 - d.prob)) * s,
                 margin=d.score_differential, left=d.game_seconds_remaining, half_left=d.half_seconds_remaining,
                 yards=d.yardline_100.where(~kick, KICKOFF), togo=d.ydstogo.where(d.down.notna(), 10), down=d.down.fillna(1),
                 timeouts=d.posteam_timeouts_remaining, their_timeouts=d.defteam_timeouts_remaining)
    d["edge"] = d.margin / np.sqrt(d.left / 3600 + .0005)                   # a lead is worth more as time runs out
    d["weight"] = 150 / d.groupby("game_id").game_id.transform("size")      # every game counts the same, however long
    return d.dropna(subset=COLS)


def fit(d):
    return HistGradientBoostingClassifier(
        max_iter=120, learning_rate=.1, max_leaf_nodes=12, min_samples_leaf=3000, l2_regularization=20,
        monotonic_cst=RISES, early_stopping=False, random_state=0).fit(d[COLS], d.won, sample_weight=d.weight)


def predict(m, d):
    """Trees move in steps, so a tiny change before kickoff could jump the live chance by several points or by none.
    Averaging over nearby pregame chances makes it move smoothly."""
    x = d[COLS]
    return np.mean([m.predict_proba(x.assign(pre=x.pre + s))[:, 1] for s in STEPS], axis=0)


def fit_overtime(d):
    """Overtime is a handful of plays a season, so it gets a small model: pregame forecast, score and field position."""
    x = np.c_[d.pre, d.margin, (50 - d.yards) / 50, np.ones(len(d))]
    return LogisticRegression(fit_intercept=False, C=10).fit(x, d.won, sample_weight=d.weight / 10).coef_[0]


def can_kneel(d):
    """Ahead with the ball, and enough downs left to run out the clock: 42 seconds a kneel, less 38 for each timeout against."""
    return (d.margin > 0) & (d.left <= np.maximum(0, 42 * (4 - d.down) - 38 * d.their_timeouts))


def predict_season(y):
    q = PLAYS[(PLAYS.qtr <= 4)]
    now = q[q.season == y]
    p = predict(fit(q[q.season < y]), now)
    return pd.Series(np.where(can_kneel(now), KNEEL, p), now.index)


def loss(y, p):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def report(d):
    d = d.assign(before=1 / (1 + np.exp(-d.pre)))
    out = {"games": int(d.game_id.nunique()), "seasons": [int(d.season.min()), int(d.season.max())], "moments": [], "calibration": []}
    for name, left in MOMENTS:
        g = d[d.left <= left].drop_duplicates("game_id")       # the first play from there on
        lead = np.where(g.margin == 0, g.before > .5, g.margin > 0)
        a, b, c = ((x == g.won).astype(float) for x in (g.p > .5, lead, g.before > .5))
        out["moments"].append({"when": name, "games": len(g), "live": a.mean(), "leader": b.mean(), "before": c.mean(),
                               "gain": (a - b).mean(), "se": (a - b).std() / len(g) ** .5})
    each = d.assign(live=loss(d.won, d.p), pregame=loss(d.won, d.before)).groupby("game_id")[["live", "pregame"]].mean()
    out["log_loss"] = each.mean().to_dict()
    fav = d.assign(said=np.maximum(d.p, 1 - d.p), right=(d.p > .5) == d.won, w=1 / d.groupby("game_id").game_id.transform("size"))
    for _, g in fav.groupby(np.minimum(np.floor(fav.said * 10), 9)):
        out["calibration"].append({"said": np.average(g.said, weights=g.w), "happened": np.average(g.right, weights=g.w), "games": g.game_id.nunique()})
    return out


def trees(m):
    """Every tree as flat lists: [feature, threshold, left, right] for a split and [value] for a leaf."""
    return [[[round(float(n["value"]), 5)] if n["is_leaf"] else
             [int(n["feature_idx"]), round(float(n["num_threshold"]), 5), int(n["left"]), int(n["right"])] for n in p[0].nodes]
            for p in m._predictors]


def main():
    global PLAYS
    PLAYS = load()
    with Pool(4) as pool:                                      # forked, so each season shares the loaded plays
        p = pd.concat(pool.map(predict_season, TEST, chunksize=1))
    tested = PLAYS.loc[p.index].assign(p=p)
    HISTORY.joinpath("live_checked.parquet").write_bytes(tested.to_parquet())
    r = report(tested[tested.season >= REPORT])
    reg = PLAYS[PLAYS.qtr <= 4]
    m = fit(reg)
    k = reg[can_kneel(reg)]
    r["kneel"] = {"plays": len(k), "won": float(k.won.mean()), "one_score": float(k.won[k.margin <= 8].mean())}
    ot = fit_overtime(PLAYS[PLAYS.qtr > 4])
    some = reg.sample(40, random_state=1)
    r["samples"] = [{"x": [float(v) for v in x], "p": float(q)} for x, q in zip(some[COLS].values, m.predict_proba(some[COLS])[:, 1])]
    OUT.write_text(json.dumps({"cols": COLS, "base": float(np.ravel(m._baseline_prediction)[0]), "trees": trees(m),
                               "overtime": [round(float(v), 4) for v in ot], "kickoff": KICKOFF, "steps": STEPS, "kneel": KNEEL, "through": TEST[-1],
                               "games": int(PLAYS.game_id.nunique()),
                               "tested": {k: v for k, v in r.items() if k != "samples"}}, separators=(",", ":")), encoding="utf-8")
    TESTS.write_text(json.dumps(r, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in r.items() if k != "samples"}, indent=1), "\novertime", ot)


if __name__ == "__main__":
    main()
