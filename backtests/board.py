"""Was the board right? Grade past moves using only what was known before each one: python -m backtests.board

Writes data/boards/track_record.json, which the site's Track record page shows.
"""
import json
import warnings

import numpy as np
import pandas as pd

from engine import data as base
from scout import college, form, history, market, nfl, sources

warnings.filterwarnings("ignore")
BOARDS = base.CACHE.parent / "boards"
r = lambda x, n=2: None if x != x else round(float(x), n)
rank = lambda a, b: r(a.corr(b, method="spearman"))


def moves(season, tables, panel):
    """Every veteran who changed teams, 2022 on: scored before the move, graded on the season after."""
    p = panel.copy()
    grade = np.where(p.grade.notna(), .7 * p.grade + .3 * p.pay_pct, np.where(p.pos == "OL", p.pay_pct, .8 * p.pay_pct))
    p["old"] = grade - (p.age - 30).clip(lower=0) * 3                 # the first version of the fit score, skills weighted evenly
    p["new"] = np.nan
    for y in range(2021, season):
        s = nfl.project(p[p.season <= y], y)
        m = p.season == y
        p.loc[m, "new"] = p.id[m].map(s)
    nxt = p[["id", "season", "share", "grade", "team_start"]].assign(season=p.season - 1)
    q = p.merge(nxt, on=["id", "season"], suffixes=("", "_next"))
    q = q[(q.season >= 2021) & (q.pay_pct >= 30) & q.team_end.notna() & q.team_start_next.notna()]
    q = q[q.team_end != q.team_start_next].assign(year=q.season + 1)
    d = sources.load("deals")
    signed = set(zip(d.gsis_id[d.type == "UFA"], d.year[d.type == "UFA"]))
    ids = sources.load("players").dropna(subset=["pfr_id"]).set_index("pfr_id").gsis_id
    t = sources.load("trades")
    traded = set(zip(t.pfr_id.map(ids), t.season))
    k = list(zip(q.id, q.year))
    q["how"] = np.where([x in traded for x in k], "trade", np.where([x in signed for x in k], "signing", ""))
    q = q[q.how != ""].copy()
    q["worked"] = np.where(q.pos == "OL", q.share_next >= .7, (q.share_next >= .5) & (q.grade_next >= 50))
    q["impact_next"] = q.share_next * q.grade_next.where(q.pos != "OL", 50).fillna(30)
    out = {}
    for how in ("signing", "trade"):
        for label, m in (("all", q.how == how), ("latest", (q.how == how) & (q.year == season))):
            z = q[m]
            row = {"moves": len(z), "worked": r(z.worked.mean())}
            for s in ("old", "new"):
                pc = z.groupby("year")[s].rank(pct=True)
                row[s] = {"fit": rank(z[s], z.impact_next), "thirds": [r(z.worked[(pc > a) & (pc <= b)].mean()) for a, b in ((0, 1 / 3), (1 / 3, 2 / 3), (2 / 3, 1))]}
            out[f"{how}_{label}"] = row
    name = sources.load("players").set_index("gsis_id").display_name
    z = q[(q.year == season) & (q.new >= 60)].assign(name=lambda x: x.id.map(name))
    row = lambda x: {"name": x["name"], "pos": x.pos, "from": x.team_end, "to": x.team_start_next, "how": x.how, "score": r(x.new, 0), "share": r(x.share_next), "grade": r(x.grade_next, 0)}
    z = z[(z.pos != "OL") & z.pay_pct.ge(75)]
    out["hits"] = [row(x) for _, x in z[z.worked & (z.new >= 80)].sort_values("impact_next", ascending=False).head(8).iterrows()]
    out["misses"] = [row(x) for _, x in z[(z.new >= 85)].sort_values("impact_next").head(8).iterrows()]
    out["passed"] = [row(x) for _, x in q[(q.year == season) & (q.new < 50) & (q.pos != "OL")].assign(name=lambda x: x.id.map(name)).sort_values("impact_next", ascending=False).head(6).iterrows()]
    return out


def prices(season, panel, pos):
    """Both price estimates against contracts signed later."""
    d = market._deals(pos)
    rows = []
    for y in range(2022, season + 1):
        p = panel[panel.season < y]
        est = market.fit_predict(p, y - 1, pos).real
        was = p[p.season == y - 1].set_index("id").pay
        z = d[d.year == y].assign(first=lambda x: x.gsis_id.map(was), second=lambda x: x.gsis_id.map(est)).dropna(subset=["first", "second"])
        rows.append(z)
    z = pd.concat(rows)
    out = {}
    for k in ("first", "second"):
        for label, m in (("big", z[k] >= 5), ("mid", z[k].between(1.3, 5)), ("small", z[k] < 1.3)):
            q = (z.pct / z[k])[m]
            out.setdefault(k, {})[label] = {"deals": int(m.sum()), "half": [r(q.quantile(.25)), r(q.quantile(.75))], "total": r(z.pct[m].sum() / z[k][m].sum())}
        m = z["first"] >= 5
        out[k]["miss"] = r(np.median((z[k] - z.pct).abs()[m]))
        e = m & (z.type == "Extension")
        out[k]["extension_total"] = r(z.pct[e].sum() / z[k][e].sum())
        u = m & (z.type != "Extension")
        out[k]["open_total"] = r(z.pct[u].sum() / z[k][u].sum())
    return out


def draft(season, now):
    """Last spring's boards against this year's rookies."""
    ranks = {}
    files = sorted((BOARDS / str(season)).glob("*.txt"))
    for f in files:
        for i, n in enumerate(f.read_text(encoding="utf-8").strip().split(";")):
            ranks.setdefault(college.norm(n), []).append(i + 1)
    b = pd.DataFrame([(k, (sum(v) + 115 * (len(files) - len(v))) / len(files)) for k, v in ranks.items()], columns=["key", "avg"])
    b["rank"] = b.avg.rank(method="first")
    d = base._csv("draft_picks/draft_picks.csv")
    d = d[d.season == season].assign(key=lambda x: x.pfr_player_name.map(college.norm))
    m = b.merge(d[["key", "pick", "gsis_id", "pfr_player_name", "team", "position"]], on="key")
    x = now.set_index("id")
    m["share"], m["grade"] = m.gsis_id.map(x.share).fillna(0), m.gsis_id.map(x.grade)
    top = m[m["rank"] <= 100]
    steals = m[(m.pick - m["rank"] >= 15)]
    best = m.sort_values("share", ascending=False).head(10)
    return {"players": len(m), "rank_snaps": -rank(m["rank"], m.share), "pick_snaps": -rank(m.pick, m.share), "rank_grade": -rank(m["rank"], m.grade), "pick_grade": -rank(m.pick, m.grade),
            "slid": {"n": len(steals), "share": r(steals.share.mean())}, "all_share": r(top.share.mean()),
            "best": [{"name": q.pfr_player_name, "team": base.FRANCHISE.get(q.team, q.team), "rank": int(q.rank_), "pick": int(q.pick), "share": r(q.share), "grade": r(q.grade, 0)} for q in best.rename(columns={"rank": "rank_"}).itertuples()]}


def run():
    season = base.current_season()
    tables = base.load()
    info = sources.load("players").drop_duplicates("gsis_id").set_index("gsis_id")
    n = nfl.run(season, tables)
    now = history.season_rows(season, n["players"], tables, info)
    panel = market.panel(now, season)
    q = form.quarterbacks(season, tables, sources.load("players"), sources.load("contracts"), check=True)
    best = q[q.p == q.groupby(["season", "team"]).p.transform("max")]
    out = {"season": season, "week": n["week"], "moves": moves(season, tables, panel), "prices": prices(season, panel, n["positions"]), "draft": draft(season, now),
           "qb": {"teams": len(best), "right": r(((best.p > .5) == best.keep).mean()),
                  "bands": [{"said": r(z.p.mean()), "happened": r(z.keep.mean()), "n": len(z)} for _, z in best.groupby(pd.cut(best.p, [0, .3, .5, .7, .9, 1]))]},
           "carry": nfl.CARRY}
    f = BOARDS / "track_record.json"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    f.write_text(json.dumps({**old, **out}, indent=1), encoding="utf-8")
    return out


if __name__ == "__main__":
    print(json.dumps(run(), indent=1))
