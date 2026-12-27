"""How the parlay of the week would have done: python -m backtests.parlay

Every week since 2018 with enough games, the model (trained only on earlier seasons) names its surest picks and the
parlay is paid at that week's real closing prices. Prices only settle the bet; the picks never see them.
"""
import json
from math import prod

import numpy as np

from engine import data, features, model
from scout.parlay import LEGS, TEST, decimal, surest

SINCE = 2018
FLIFF_CUT = .0613   # Fliff's median margin on 13 Week 12 games: https://oddspapi.io/blog/fliff-api-odds-access/


def weeks():
    """One list of games per week, each with the model's chance, both prices and the winner."""
    history, _ = features.build_history(data.load())
    bt = model.backtest(history, range(SINCE, int(history.season.max()) + 1))
    g = data._teams(data._csv("schedules/games.csv"), "home_team", "away_team")
    bt = bt[["game_id", "prob", "home_won"]].merge(g, on="game_id")
    bt = bt[bt.home_moneyline.notna() & bt.away_moneyline.notna()]
    return [[{"game_id": r.game_id, "home": r.home_team, "away": r.away_team, "home_prob": r.prob,
              "won": r.home_team if r.home_won else r.away_team,
              "price": {r.home_team: decimal(r.home_moneyline), r.away_team: decimal(r.away_moneyline)}} for r in part.itertuples()]
            for _, part in bt.groupby(["season", "week"])]


def play(slates, legs):
    """$1 on every week's parlay."""
    said, hit, profit, fliff, pays = [], [], [], [], []
    for games in slates:
        picks = surest(games, legs)
        if not picks:
            continue
        g = {x["game_id"]: x for x in games}
        won = all(g[x["game_id"]]["won"] == x["team"] for x in picks)
        pay = prod(g[x["game_id"]]["price"][x["team"]] for x in picks)
        # The same bet at a book with Fliff's cut: take this book's cut out of each price, then put Fliff's in.
        cut = prod(sum(1 / p for p in g[x["game_id"]]["price"].values()) / (1 + FLIFF_CUT) for x in picks)
        said.append(prod(x["prob"] for x in picks))
        hit.append(won)
        pays.append(pay)
        profit.append(won * pay - 1)
        fliff.append(won * pay * cut - 1)
    return {"legs": legs, "weeks": len(hit), "hits": int(sum(hit)), "said": float(np.mean(said)), "pays": float(np.median(pays)),
            "profit": float(np.mean(profit)), "error": float(np.std(profit, ddof=1) / len(hit) ** .5), "fliff": float(np.mean(fliff))}


def main():
    slates = weeks()
    runs = [play(slates, n) for n in (2, 3, 4, 5)]
    out = {"since": SINCE, **next(r for r in runs if r["legs"] == LEGS), "others": [r for r in runs if r["legs"] != LEGS]}
    out = json.loads(json.dumps(out), parse_float=lambda x: round(float(x), 4))
    TEST.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    return runs


if __name__ == "__main__":
    for r in main():
        print(f"{r['legs']} picks: hit {r['hits']} of {r['weeks']} ({r['hits'] / r['weeks']:.0%}), said {r['said']:.0%}, pays {r['pays']:.2f}x, "
              f"profit per $1 {r['profit']:+.2f} (error {r['error']:.2f}), with Fliff's cut {r['fliff']:+.2f}")
