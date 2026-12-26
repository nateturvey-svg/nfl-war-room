"""What would each player be paid? Learned from contracts signed in earlier years."""
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

from . import sources

POSITIONS = ["QB", "RB", "WR", "TE", "OL", "IDL", "EDGE", "LB", "CB", "S"]
CONTRACT = {"QB": "QB", "WR": "WR", "TE": "TE", "RB": "RB", "FB": "RB", "LT": "OL", "RT": "OL", "LG": "OL", "RG": "OL", "C": "OL",
            "IDL": "IDL", "ED": "EDGE", "LB": "LB", "CB": "CB", "S": "S"}
PFF = {"QB": "QB", "WR": "WR", "TE": "TE", "HB": "RB", "FB": "RB", "T": "OL", "G": "OL", "C": "OL", "DI": "IDL", "ED": "EDGE", "LB": "LB", "CB": "CB", "S": "S"}
SNAP = {"QB": "QB", "WR": "WR", "TE": "TE", "RB": "RB", "FB": "RB", "T": "OL", "G": "OL", "C": "OL", "OL": "OL", "DT": "IDL", "NT": "IDL", "DL": "IDL",
        "DE": "EDGE", "OLB": "EDGE", "LB": "LB", "ILB": "LB", "MLB": "LB", "CB": "CB", "DB": "CB", "S": "S", "SS": "S", "FS": "S"}
DEFENSE = {"IDL", "EDGE", "LB", "CB", "S"}   # the snap file blurs these, so better sources may correct them; on offense it is reliable
OFFENSIVE_LINE = {"LT": "Tackle", "RT": "Tackle", "T": "Tackle", "LG": "Guard", "RG": "Guard", "G": "Guard", "C": "Center"}


def positions(snaps, players, contracts):
    """player id -> position group, best source first."""
    out = {}
    for ids, vals, table in ((snaps.gsis_id, snaps.position, SNAP), (contracts.gsis_id, contracts.position, CONTRACT), (players.gsis_id, players.pff_position, PFF)):
        out.update({i: table[v] for i, v in zip(ids, vals) if v in table and (i not in out or (table[v] in DEFENSE) == (out[i] in DEFENSE) and (out[i] in DEFENSE))})
    return out


def estimate(season, snaps, players, contracts, pos):
    """Expected pay as a share of the salary cap (x100) for the season after `season`."""
    year = season + 1
    s = snaps.dropna(subset=["gsis_id"]).assign(p=lambda d: d[["offense_pct", "defense_pct"]].max(axis=1))
    weeks = s[s.week <= 18].groupby("season").week.max()
    s = s[s.week <= 18].groupby(["gsis_id", "season"]).agg(share=("p", "sum"), games=("p", "size")).reset_index()
    prod = sources.production()
    h = s.merge(prod, on=["gsis_id", "season"], how="outer")
    cols = ["share", "games", *sources.PROD]
    if season in weeks.index:  # scale an unfinished season up to full length
        m = h.season == season
        h[cols] = h[cols].astype(float)
        h.loc[m, cols] *= 18 / weeks[season]
    hist = h.set_index(["gsis_id", "season"])[cols].to_dict("index")
    info = players.set_index("gsis_id")
    born = pd.to_numeric(info.birth_date.str[:4]).to_dict()
    first, pick = info.rookie_season.to_dict(), info.draft_pick.to_dict()
    deals = {k: list(zip(g.year_signed, g.apy_cap_pct * 100)) for k, g in contracts.sort_values(["year_signed", "apy_cap_pct"]).groupby("gsis_id")}

    def row(i, y):
        a, b = hist.get((i, y - 1), {}), hist.get((i, y - 2), {})
        past = [d for d in deals.get(i, []) if d[0] <= y - 1]
        d = past[-1] if past else (np.nan, np.nan)
        n = pick.get(i, np.nan)
        n = n if n == n and n else 270
        return [POSITIONS.index(pos[i]), y - born.get(i, np.nan), y - first.get(i, np.nan), n, np.log(n), d[1], y - d[0],
                *(a.get(c, np.nan) for c in cols), *(b.get(c, np.nan) for c in ("share", "games"))]

    v = contracts[(contracts.year_signed >= 2014) & (contracts.year_signed <= season) & contracts.gsis_id.isin(pos)].copy()
    v = v[v.year_signed - v.gsis_id.map(first) >= 3].sort_values("apy_cap_pct").drop_duplicates(["gsis_id", "year_signed"], keep="last")
    clean = lambda rows: np.nan_to_num(np.array(rows, float), nan=-1)
    X, y = clean([row(i, int(t)) for i, t in zip(v.gsis_id, v.year_signed)]), np.sqrt(v.apy_cap_pct.values * 100)
    make = lambda: HistGradientBoostingRegressor(max_iter=250, learning_rate=.05, max_depth=6, min_samples_leaf=25, categorical_features=[0], random_state=0)
    last = v.year_signed.values == season          # check on this year's deals before using it
    test = make().fit(X[~last], y[~last]).predict(X[last]).clip(0) ** 2
    big = test > 1.3                               # stars usually beat a cautious estimate; correct by how much they just did
    lift = float((y[last][big] ** 2).sum() / test[big].sum())
    ids = [i for i in s[s.season >= season - 1].gsis_id.unique() if i in pos]
    pay = make().fit(X, y).predict(clean([row(i, year) for i in ids])).clip(0) ** 2
    pay = np.where(pay > 1.3, pay * lift, pay)
    return dict(zip(ids, pay)), {"lift": lift, "correlation": float(np.corrcoef(test, y[last] ** 2)[0, 1]), "deals": int(last.sum()), "typical_miss": float(np.median(np.abs(test - y[last] ** 2)))}
