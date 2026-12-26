"""Rebuild past seasons' player grades, each using only what was known then: python -m scout.history

Only needed if the grading in scout/nfl.py changes. The result ships with the project (data/boards/player_history.parquet).
"""
import pandas as pd

from engine import data as base

from . import market, nfl, sources

FIRST = 2018   # pressure and coverage charting starts here
DIR = sources.DIR.parent / "history"


def download(last, log=print):
    DIR.mkdir(parents=True, exist_ok=True)
    for y in range(FIRST, last + 1):
        log(f"Downloading {y}")
        p = sources._pq(f"pbp/play_by_play_{y}.parquet")
        reg = p[p.season_type == "REG"]
        reg[reg.penalty_player_id.notna()][["week", "penalty_team", "penalty_player_id", "penalty_type"]].to_parquet(DIR / f"pen_{y}.parquet")
        p = reg[sources.PBP]
        p[p.epa.notna() & ((p.qb_dropback == 1) | (p.rush_attempt == 1)) & (p.qb_kneel != 1) & (p.qb_spike != 1)].to_parquet(DIR / f"pbp_{y}.parquet")
        for k in ("def", "pass", "rush", "rec"):
            d = sources._pq(f"pfr_advstats/advstats_week_{k}_{y}.parquet")
            d[d.game_type == "REG"].to_parquet(DIR / f"pfr_{k}_{y}.parquet")
        for k in ("receiving", "rushing"):
            d = sources._pq(f"nextgen_stats/ngs_{k}.parquet")
            d[(d.season == y) & (d.week == 0) & (d.season_type == "REG")].to_parquet(DIR / f"ngs_{k}_{y}.parquet")
        w = base._csv(f"stats_player/stats_player_week_{y}.csv")
        w = w[w.season_type == "REG"]
        w.assign(ball=w.def_interceptions.fillna(0) + w.def_pass_defended.fillna(0))[["player_id", "team", "week", "ball"]].to_parquet(DIR / f"ball_{y}.parquet")


def season_rows(season, players, tables, info):
    """One season's grades in the shape the price and projection models use."""
    p = players.copy()
    p["grade"] = [market.grade(r, nfl.SKILLS, nfl.WEIGHT) for r in p.to_dict("records")]
    r = tables["roster"]
    r = r[r.season == season].sort_values("week")
    p["team_end"], p["team_start"] = (p.index.map(r.drop_duplicates("gsis_id", keep=k).set_index("gsis_id").team) for k in ("last", "first"))
    p["age"] = season + 1 - pd.to_numeric(p.index.map(info.birth_date).str[:4])
    p["rookie"], p["pick"], p["season"] = p.index.map(info.rookie_season), p.index.map(info.draft_pick), season
    p.index.name = "id"
    skills = sorted({k for s in nfl.SKILLS.values() for k in s} & set(p))
    return p.reset_index()[["id", "season", "pos", "share", "pay", "pay_pct", "grade", "team_start", "team_end", "age", "rookie", "pick", *skills]]


def build(log=print):
    last = base.current_season() - 1
    tables = base.load()
    info = sources.load("players").drop_duplicates("gsis_id").set_index("gsis_id")
    s, out = tables["snaps"], []
    for y in range(FIRST, last + 1):
        log(f"Grading {y}")
        n = nfl.run(y, {**tables, "snaps": s[s.season <= y]})
        out.append(season_rows(y, n["players"], tables, info))
    pd.concat(out, ignore_index=True).to_parquet(sources.DIR.parent / "boards" / "player_history.parquet", index=False)


if __name__ == "__main__":
    download(base.current_season() - 1)
    build()
