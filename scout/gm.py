"""How each general manager has behaved: open-market spending, extensions, trades, and paying above or below estimate.

Only habits that carry over from one year to the next are used, and each is pulled toward league average by how
well it carries over (see `CARRY`, measured on 2019-2026).
"""
import numpy as np
import pandas as pd

from engine import data as base

from . import sources
from .market import CAPS

CARRY = {"outside": .32, "extensions": .20, "trades": .28, "premium": .16}
NICK = {"ARI": "Cardinals", "ATL": "Falcons", "BAL": "Ravens", "BUF": "Bills", "CAR": "Panthers", "CHI": "Bears", "CIN": "Bengals", "CLE": "Browns", "DAL": "Cowboys",
        "DEN": "Broncos", "DET": "Lions", "GB": "Packers", "HOU": "Texans", "IND": "Colts", "JAX": "Jaguars", "KC": "Chiefs", "LA": "Rams", "LAC": "Chargers", "LV": "Raiders",
        "MIA": "Dolphins", "MIN": "Vikings", "NE": "Patriots", "NO": "Saints", "NYG": "Giants", "NYJ": "Jets", "PHI": "Eagles", "PIT": "Steelers", "SEA": "Seahawks",
        "SF": "49ers", "TB": "Buccaneers", "TEN": "Titans", "WAS": "Commanders"}
CODE = {v: k for k, v in NICK.items()} | {"Washington": "WAS", "Redskins": "WAS"}


def run(season, panel):
    g = pd.read_csv(base.CACHE.parent / "boards" / "gms.csv").set_index("team")
    first = 2019
    d = sources.load("deals")
    d = d[d.year.between(first, season)].copy()
    d["t"], d["pct"] = d.team.map(CODE), d.apy / d.year.map(CAPS) * 100
    before = panel.assign(year=panel.season + 1)[["id", "year", "team_end", "pay"]]
    d = d.merge(before, left_on=["gsis_id", "year"], right_on=["id", "year"], how="left").dropna(subset=["t"])
    d = d.sort_values("pct").drop_duplicates(["gsis_id", "year", "t", "type"], keep="last")
    ufa = d[(d.type == "UFA") & d.team_end.notna() & (d.t != d.team_end)]
    tr = sources.load("trades")
    tr = tr[tr.season.between(first, season) & tr.pfr_id.notna()].assign(t=lambda x: x.received.replace(base.FRANCHISE))
    paid = d[d.type.isin(["UFA", "Extension"]) & (d.pay > 1.3)].copy()
    paid["premium"] = np.log(paid.pct / paid.pay).clip(-1, 1)
    paid["premium"] -= paid.groupby(["type", "year"]).premium.transform("mean")   # against what everyone paid that year
    idx = pd.MultiIndex.from_product([list(NICK), range(first, season + 1)])
    table = pd.DataFrame({"outside": ufa.groupby(["t", "year"]).pct.sum().reindex(idx).fillna(0),
                          "extensions": d[(d.type == "Extension") & (d.pct > 3)].groupby(["t", "year"]).size().reindex(idx).fillna(0),
                          "trades": tr.groupby(["t", "season"]).size().reindex(idx).fillna(0),
                          "premium": paid.groupby(["t", "year"]).premium.mean().reindex(idx)})
    out = {}
    for t in NICK:
        since = max(first, int(g.since[t]))
        mine = table.loc[t]
        mine = mine[mine.index >= since]
        r = {"gm": g.gm[t], "since": int(g.since[t]), "years": len(mine), "note": g.note[t] if isinstance(g.note[t], str) else ""}
        for k, carry in CARRY.items():
            league = table[k].mean()
            v = mine[k].dropna()
            trust = len(v) * carry / (1 + (len(v) - 1) * carry) if len(v) else 0
            r[k] = float(league + trust * (v.mean() - league)) if len(v) else float(league)
            r[k + "_seen"] = float(v.mean()) if len(v) else None
        out[t] = r
    for k in CARRY:
        order = pd.Series({t: r[k] for t, r in out.items()}).rank(ascending=False, method="min")
        for t in out:
            out[t][k + "_rank"] = int(order[t]) if out[t]["years"] else None
    return out
