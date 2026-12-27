"""Do teams keep winning close games? Compares each season's one-score record with the next one: python -m backtests.close_games"""
import json

import pandas as pd

from engine.data import CACHE
from scout.boards import DIR

OUT = DIR / "close_games.json"


def seasons(games, first=1999):
    """One row per team and season: games decided by 1 to 8 points, and the share won."""
    g = games[(games.game_type == "REG") & games.home_score.notna() & (games.season >= first)]
    margin = g.home_score - g.away_score
    r = pd.concat([pd.DataFrame({"season": g.season, "team": g.home_team, "margin": margin}),
                   pd.DataFrame({"season": g.season, "team": g.away_team, "margin": -margin})])
    r = r[r.margin.abs().between(1, 8)]
    return r.groupby(["season", "team"]).margin.agg(games="size", won=lambda m: (m > 0).mean()).reset_index()


def run(last, log=print):
    f = seasons(pd.read_parquet(CACHE / "games.parquet"))
    f = f[f.season <= last]                             # finished seasons only
    pairs = f.merge(f.assign(season=f.season - 1), on=["season", "team"], suffixes=("", "_next"))
    enough = pairs[pairs.games >= 6]
    out = {"first": int(f.season.min()), "last": last, "carry": round(pairs.won.corr(pairs.won_next), 2)}
    for name, x in (("lucky", enough[enough.won >= .75]), ("unlucky", enough[enough.won <= .35])):
        out[name] = {"teams": len(x), "won": round(x.won.mean(), 3), "next": round(x.won_next.mean(), 3)}
    OUT.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    log(out)


if __name__ == "__main__":
    run(2025)
