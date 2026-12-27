"""What has changed during the season: hot and cold runs, new starters, and who keeps the quarterback job."""
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from . import nfl

RECENT = 5


def players(season, tables, pos, week):
    """player -> recent snap share against earlier, and how his recent percentiles differ from his earlier ones."""
    c, _, _ = nfl._counts(season, tables, (week - RECENT + 1, week))
    c["pos"] = c.id.map(pos)
    b, _, _ = nfl._counts(season, tables, (1, week - RECENT))
    b["pos"] = b.id.map(pos)
    s = tables["snaps"]
    s = s[(s.season == season) & (s.week <= week)].dropna(subset=["gsis_id"])
    s = s.assign(p=s[["offense_pct", "defense_pct"]].max(axis=1))
    played = s.groupby("team").week.apply(lambda w: sorted(set(w)))          # skips the bye
    last = s.sort_values("week").drop_duplicates("gsis_id", keep="last").set_index("gsis_id").team
    out = {}
    piv = s.pivot_table(index="gsis_id", columns="week", values="p", aggfunc="max")
    for i, t in last.items():
        w = played[t]
        r = piv.loc[i].reindex(w).fillna(0)
        if len(w) > 7:
            out[i] = {"now": float(r.iloc[-4:].mean()), "before": float(r.iloc[:-4].mean())}
    for ps in nfl.POSITIONS:
        if ps == "OL":
            continue
        for sk in nfl.SKILLS[ps]:
            if sk in ("rushing", "separation"):   # published only as season totals
                continue
            num, den, trust = nfl.RATES[sk]
            q = [d[d.pos == ps].groupby("id")[[num, den]].sum() for d in (b, c)]
            q = [d[d[den] >= trust * k] for d, k in zip(q, (.5, .3))]
            j = pd.concat([d[num] / d[den] for d in q], axis=1, join="inner").rank(pct=True) * 100
            if sk in nfl.LOW_IS_GOOD:
                j = 100 - j
            for i, (x, y) in zip(j.index, j.values):
                if i in out:
                    out[i].setdefault("skills", {})[sk] = [round(x), round(y)]
    return out


def _qb_rows(tables, players_, deals, y, status=None):
    G, q = tables["games"], tables["qb"]
    g = G[(G.season == y) & (G.game_type == "REG") & G.home_score.notna()]
    st = pd.concat([g[["week", f"{s}_team", f"{s}_qb_id"]].set_axis(["week", "team", "id"], axis=1) for s in ("home", "away")]).dropna().sort_values("week")
    q = q.merge(pd.concat([G[["season", "week", f"{s}_team", f"{s}_qb_id"]].set_axis(["season", "week", "team", "player_id"], axis=1) for s in ("home", "away")]), on=["season", "week", "team", "player_id"])
    info = players_
    rows = []
    for (t, i), d in st.groupby(["team", "id"]):
        a, p = q[(q.player_id == i) & (q.season == y)], q[(q.player_id == i) & (q.season < y) & (q.season >= y - 3)]
        n = info.loc[i] if i in info.index else None
        k = deals.get(i, [])
        k = [x for x in k if x[0] <= y]
        mine = st[st.team == t]
        rows.append({"season": y, "team": t, "id": i, "starts": len(d), "last": float(mine.iloc[-1].id == i), "epa": a.epa.sum(), "plays": a.plays.sum(), "old_epa": p.epa.sum(), "old_plays": p.plays.sum(),
                     "exp": y - n.rookie_season if n is not None else 0, "pick": n.draft_pick if n is not None and n.draft_pick > 0 else 262,
                     "pay": k[-1][2] if k else .3, "signed": float(bool(k) and k[-1][0] + k[-1][1] - 1 > y)})
    return pd.DataFrame(rows)


def _x(d):
    this = d.epa / (d.plays + 150)
    career = (d.old_epa + d.epa - 6) / (d.old_plays + d.plays + 200)
    return np.column_stack([this * 10, career * 10, np.log(d.pick), d.pay.clip(upper=20) / 5, d.signed, d.exp <= 2, d.exp >= 12, d.starts.clip(upper=12) / 6, d["last"]]).astype(float)


def quarterbacks(season, tables, players_, contracts, first=2013, check=False, now=None):
    """team -> chance each quarterback who started this season is next year's Week 1 starter, and the chance it is one of them.

    now: player -> current team. Starters who have left get no chance: none of the 12 since 2018 was back for the next Week 1."""
    info = players_.set_index("gsis_id")
    deals = {k: list(zip(g.year_signed, g.years.fillna(1), g.apy_cap_pct * 100)) for k, g in contracts[contracts.position == "QB"].sort_values("year_signed").groupby("gsis_id")}
    G = tables["games"]
    frames = []
    for y in range(first, season + 1):
        d = _qb_rows(tables, info, deals, y)
        nxt = G[(G.season == y + 1) & (G.game_type == "REG") & (G.week <= 2)].sort_values("week")
        w1 = {}
        for g in nxt.itertuples():
            w1.setdefault(g.home_team, g.home_qb_id)
            w1.setdefault(g.away_team, g.away_qb_id)
        d["keep"] = [float(w1.get(t) == i) for t, i in zip(d.team, d.id)]
        frames.append(d)
    a = pd.concat(frames, ignore_index=True)
    fit = lambda q: LogisticRegression(C=.5, max_iter=500).fit(_x(q), q.keep)
    if check:
        out = []
        for y in range(2018, season):
            b = a[a.season == y].copy()
            b["p"] = fit(a[a.season < y]).predict_proba(_x(b))[:, 1]
            out.append(b)
        return pd.concat(out)
    b = a[a.season == season].copy()
    b["p"] = fit(a[a.season < season]).predict_proba(_x(b))[:, 1]
    if now is not None:
        b.loc[[now.get(i) != t for i, t in zip(b.id, b.team)], "p"] = 0
    out = {}
    for t, d in b.groupby("team"):
        s = max(d.p.sum(), 1)
        out[t] = {"chance": round(float((d.p / s).sum()), 3), "qbs": [{"id": r.id, "name": info.display_name.get(r.id, r.id), "starts": int(r.starts), "current": bool(r.last), "epa": round(r.epa / max(r.plays, 1), 3), "chance": round(r.p / s, 3)}
                                                                      for r in d.sort_values("p", ascending=False).itertuples()]}
    return out
