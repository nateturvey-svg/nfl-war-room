"""Grade the finished forecast against betting favorites: python -m backtests.outside_check

This is an outside check only. It runs after the forecast is written, reads the lines straight from the public
schedule file and saves only who was favored, in its own file. Nothing in engine/ or update.py reads that file.
"""
import json
from pathlib import Path

import pandas as pd

from engine import data, features, model

SITE = Path(__file__).resolve().parent.parent / "site" / "data"
OUT = SITE / "outside_check.json"
SINCE = 2018


def favorites():
    """game_id -> the betting favorite. Even games are left out."""
    g = data._teams(data._csv("schedules/games.csv"), "home_team", "away_team")
    g = g[(g.season >= SINCE) & g.spread_line.notna() & (g.spread_line != 0)]   # positive: home team favored
    return dict(zip(g.game_id, g.home_team.where(g.spread_line > 0, g.away_team)))


def grade(bt, fav):
    """How often each side was right, on the same games."""
    b = bt[bt.game_id.isin(fav)]
    winner = b.home_team.where(b.home_won == 1, b.away_team)
    pick = b.home_team.where(b.prob > .5, b.away_team)
    line = b.game_id.map(fav)
    apart = pick != line
    return {"since": SINCE, "games": len(b), "model": float((pick == winner).mean()), "favorite": float((line == winner).mean()),
            "apart": {"games": int(apart.sum()), "model": float((pick == winner)[apart].mean())}}


def clear():
    """A stale favorite could point at the wrong team, so drop them if the check can't run."""
    if OUT.exists():
        d = json.loads(OUT.read_text(encoding="utf-8"))
        OUT.write_text(json.dumps(d | {"favorites": {}}, separators=(",", ":")), encoding="utf-8")


def run():
    fav = favorites()
    history, _ = features.build_history(data.load())
    out = grade(model.backtest(history, range(SINCE, int(history.season.max()) + 1)), fav)
    coming = json.loads((SITE / "forecast.json").read_text(encoding="utf-8"))["predictions"]
    out["favorites"] = {p["game_id"]: fav[p["game_id"]] for p in coming if p["game_id"] in fav}
    OUT.write_text(json.dumps(json.loads(pd.Series(out).to_json(double_precision=4)), separators=(",", ":")), encoding="utf-8")
    return out


if __name__ == "__main__":
    r = run()
    print(f"Since {r['since']}, {r['games']:,} games: model {r['model']:.1%}, betting favorite {r['favorite']:.1%}. "
          f"When they disagreed ({r['apart']['games']} games) the model was right {r['apart']['model']:.0%} of the time.")
