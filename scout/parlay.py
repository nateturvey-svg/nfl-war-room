"""Parlay of the week: python -m scout.parlay

The three surest picks among the games still to come. Only the model's win chances choose them. Betting prices
(DraftKings, as shown by ESPN) are read after that, to show what the bet would pay, and nothing in engine/ sees them.

The parlay can change with the news until its first game kicks off. Then it freezes in data/parlays/{season}.json,
picks and prices, so its record can't be improved afterwards.
"""
import json
from datetime import datetime, timezone
from math import prod
from pathlib import Path

from engine.inactives import BOARD, CODES, espn_week, get
from engine.locks import iso, kickoff, when

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / "data" / "parlays"
TEST = ROOT / "data" / "boards" / "parlay_test.json"
OUT = ROOT / "site" / "data" / "parlay.json"
LEGS = 3
BOOK = "DraftKings"


def surest(games, legs=LEGS):
    """The parlay: the teams with the best win chances, or nothing if there are too few games."""
    picks = [{"game_id": g["game_id"], "team": g["home"] if g["home_prob"] >= .5 else g["away"],
              "over": g["away"] if g["home_prob"] >= .5 else g["home"], "prob": max(g["home_prob"], 1 - g["home_prob"])} for g in games]
    return sorted(picks, key=lambda x: (-x["prob"], x["game_id"]))[:legs] if len(picks) >= legs else []


def decimal(american):
    """What a $1 bet returns, stake included: -200 -> 1.5, +150 -> 2.5. None if there is no price."""
    try:
        a = 100 if str(american).upper() == "EVEN" else int(american)
    except (TypeError, ValueError):
        return None
    return (1 + a / 100 if a > 0 else 1 + 100 / -a) if abs(a) >= 100 else None


def prices(season, week, kind, get=get):
    """team -> its price to win this week's game, as American odds."""
    t, w = espn_week(week, kind)
    out = {}
    for e in (get(BOARD.format(season=season, kind=t, week=w)) or {}).get("events", []):
        game = e["competitions"][0]
        line = next((o for o in game.get("odds") or [] if o and BOOK in o.get("provider", {}).get("name", "")), {})
        for c in game["competitors"]:
            code = c["team"]["abbreviation"]
            american = ((line.get("moneyline") or {}).get(c["homeAway"]) or {}).get("close", {}).get("odds")
            if decimal(american):
                out[CODES.get(code, code)] = 100 if str(american).upper() == "EVEN" else int(american)
    return out


def grade(entry, games):
    """Mark each finished leg won, lost or push (a tie, which the bet simply drops)."""
    scores = {g.game_id: (g.home_team, g.home_score, g.away_score) for g in games.itertuples() if g.home_score == g.home_score}
    for leg in entry["legs"]:
        if leg["game_id"] in scores:
            home, h, a = scores[leg["game_id"]]
            leg["result"] = "push" if h == a else "won" if (h > a) == (leg["team"] == home) else "lost"
    done = [leg.get("result") for leg in entry["legs"]]
    entry["result"] = "lost" if "lost" in done else None if None in done else "won"


def update(forecast, games, old, now, get=get):
    """This season's parlays, with this week's added or refreshed if its first game hasn't kicked off."""
    weeks = {w["week"]: w for w in old}
    week, season = forecast["week"], forecast["season"]
    if week not in weeks or now < when(weeks[week]["first_kickoff"]):
        coming = [p | {"kickoff": kickoff(p["date"], p["time"])} for p in forecast["predictions"] if p["week"] == week]
        coming = [p for p in coming if p["kickoff"] > now]
        legs = surest(coming)
        if legs:
            starts = {p["game_id"]: p["kickoff"] for p in coming}
            try:
                line = prices(season, week, coming[0]["type"], get)
            except Exception as e:  # the picks don't need the prices, so they go up without them
                print(f"No prices: {type(e).__name__}: {e}")
                line = {}
            before = {(x["game_id"], x["team"]): x["price"] for x in weeks.get(week, {}).get("legs", [])}
            for x in legs:
                x["prob"] = round(x["prob"], 4)
                x["price"] = line.get(x["team"], before.get((x["game_id"], x["team"])))
                x["kickoff"] = iso(starts[x["game_id"]])
            weeks[week] = {"week": week, "saved_at": iso(now), "first_kickoff": min(x["kickoff"] for x in legs), "legs": legs}
    for w in weeks.values():
        grade(w, games)
    return [weeks[k] for k in sorted(weeks)]


def main(now=None):
    import pandas as pd

    forecast = json.loads((ROOT / "site" / "data" / "forecast.json").read_text(encoding="utf-8"))
    f = FOLDER / f"{forecast['season']}.json"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
    new = update(forecast, pd.read_parquet(ROOT / "data" / "cache" / "games.parquet"), old, now or datetime.now(timezone.utc))
    FOLDER.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(new, indent=1) + "\n", encoding="utf-8")
    test = json.loads(TEST.read_text(encoding="utf-8")) if TEST.exists() else None
    OUT.write_text(json.dumps({"season": forecast["season"], "book": BOOK, "weeks": new, "test": test}, separators=(",", ":")),
                   encoding="utf-8")
    for w in new[-1:]:
        print(f"Week {w['week']}: " + ", ".join(f"{x['team']} {x['prob']:.0%} ({x['price']})" for x in w["legs"])
              + f". All three: {prod(x['prob'] for x in w['legs']):.0%}")


if __name__ == "__main__":
    main()
