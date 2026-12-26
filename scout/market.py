"""Second price estimate: what a player is likely to cost once extensions and next year's cap are counted.

`value.estimate` is learned from every deal, so it is a fair guess for an ordinary free agent. Stars rarely sign
ordinary deals: they are extended or tagged at the top of the market. This model learns from open-market deals and
extensions separately, sees how the player graded and what the top of his position earns, then averages the two prices
by how likely such a player is to be extended. It is applied to next year's larger salary cap.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from . import sources
from .value import POSITIONS

CAPS = {2016: 155.3, 2017: 167.0, 2018: 177.2, 2019: 188.2, 2020: 198.2, 2021: 182.5, 2022: 208.2, 2023: 224.8, 2024: 255.4, 2025: 279.2, 2026: 301.2}
COLS = ["pi", "age", "exp", "lpick", "pay", "pay1", "share", "share1", "grade", "grade1", "best", "top5", "mid", "ext"]


def grade(r, skills, weights):
    """One number for a player: his skill percentiles, weighted the way team units are."""
    have = [(w, r[k]) for k, w in zip(skills[r["pos"]], weights[r["pos"]]) if r.get(k) == r.get(k) and r.get(k) is not None]
    return sum(w * v for w, v in have) / sum(w for w, _ in have) if sum(w for w, _ in have) > .4 else np.nan


def panel(now, season):
    """Every player-season grade so far. Finished seasons come from the shipped history file."""
    f = sources.DIR.parent / "boards" / "player_history.parquet"
    old = pd.read_parquet(f)
    return pd.concat([old[old.season < season], now], ignore_index=True)


def _deals(pos):
    d = sources.load("deals")
    d = d[d.type.isin(["UFA", "SFA", "Extension"]) & d.year.isin(CAPS)].copy()
    d["pct"] = d.apy / d.year.map(CAPS) * 100
    d["pos"] = d.gsis_id.map(pos)
    return d[d.pct > .05].dropna(subset=["pos"]).sort_values("pct").drop_duplicates(["gsis_id", "year"], keep="last")


def _features(p, deals, years):
    p = p.sort_values(["id", "season"]).copy()
    g = p.groupby("id")
    p["grade1"], p["share1"], p["pay1"], p["best"] = g.grade.shift(), g.share.shift(), g.pay.shift(), g.grade.cummax()
    top = {}
    for y in years:
        for ps in POSITIONS:
            q = deals[(deals.year < y) & (deals.year >= y - 3) & (deals.pos == ps)].pct.sort_values(ascending=False)
            top[y, ps] = q.head(5).mean(), q.iloc[15:25].mean()
    p["year"] = p.season + 1
    p["top5"] = [top.get(k, (np.nan, np.nan))[0] for k in zip(p.year, p.pos)]
    p["mid"] = [top.get(k, (np.nan, np.nan))[1] for k in zip(p.year, p.pos)]
    p["pi"], p["exp"], p["lpick"] = p.pos.map(POSITIONS.index), p.year - p.rookie, np.log(p.pick.where(p.pick > 0).fillna(270))
    return p


def _x(p):
    return np.column_stack([np.log(p.pay), p.age, (p.age - 30).clip(lower=0), p.share, p.grade.fillna(45), p.lpick, p.pay1.fillna(p.pay)])


def fit_predict(p, season, pos):
    """Realistic price, as a share of the cap (x100), for everyone in `season`."""
    d = _deals(pos)
    d = d[d.year <= season]
    p = _features(p, d, range(2019, season + 2))
    m = d.merge(p, left_on=["gsis_id", "year"], right_on=["id", "year"], suffixes=("_d", ""))
    m = m[(m.exp >= 3) & m.pay.notna()].copy()
    m["ext"] = (m.type == "Extension").astype(int)
    model = HistGradientBoostingRegressor(max_iter=200, learning_rate=.04, max_depth=4, min_samples_leaf=20, categorical_features=[0], loss="absolute_error", random_state=0)
    model.fit(m[COLS].astype(float), np.log(m.pct), sample_weight=.3 + m.pct.clip(upper=8) / 4)
    # How likely is a player like this to be locked up by a team, rather than sign on the open market?
    kind = make_pipeline(StandardScaler(), LogisticRegression()).fit(_x(m), m.ext)
    q = p[(p.season == season) & (p.pay > 0)]
    chance = kind.predict_proba(_x(q.assign(age=q.age.fillna(27))))[:, 1]
    plain, core = (np.exp(model.predict(q.assign(ext=e)[COLS].astype(float))) for e in (0, 1))
    return pd.DataFrame({"id": q.id.values, "plain": plain, "core": core, "real": np.exp(chance * np.log(core) + (1 - chance) * np.log(plain))}).set_index("id")
