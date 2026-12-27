"""Head coach and general manager market: reported job news, who is mentioned for the jobs, and live records.

The reports in data/boards/coach_market.json are kept by hand. This file adds what can be looked up: head coaching
records, who holds each job now (data/boards/coaches_now.json, refreshed by scout/league_update.py) and anyone hired.
"""
import csv
import json
import re

from . import sources
from .boards import DIR

plain = lambda x: re.sub(r"[^a-z]", "", x.lower())


def records(games, names):
    """Regular-season wins, losses and ties as a head coach."""
    g = games[(games.game_type == "REG") & games.home_score.notna() & games.away_score.notna()]
    out = {}
    for x in g.itertuples():
        for coach, mine, theirs in ((x.home_coach, x.home_score, x.away_score), (x.away_coach, x.away_score, x.home_score)):
            if coach in names:
                out.setdefault(coach, [0, 0, 0])[0 if mine > theirs else 1 if mine < theirs else 2] += 1
    return out


def combine(market, coaches, gms, record, tests=None):
    """Put the reports and today's job holders together. A job that has changed hands stops being on the market."""
    teams = {}
    for t, now in coaches.items():
        m = market["teams"].get(t, {})
        x = {"coach": now["name"], "hc": m.get("hc", "none"), "gm": m.get("gm", "none"), "news": m.get("news", [])}
        if not now["name"]:
            x["hc"] = "open"
        elif now.get("interim"):
            x["hc"] = "open"
            x["interim"] = True
        elif m and plain(now["name"]) != plain(m["coach"]):   # the reports are about someone who has left
            x["hc"] = "hired"
        gm = gms.get(t)
        if gm:
            x["gm_name"] = None if gm["gm"] == "Position open" else gm["gm"]
            if gm["gm"] == "Position open" or gm["note"].startswith("Interim"):
                x["gm"] = "open"
            elif x["gm"] == "open":
                x["gm"] = "hired"
        if "hired" in (x["hc"], x["gm"]):
            x["news"] = []
        teams[t] = x
    held = {plain(x["name"]) for x in coaches.values() if x["name"] and not x.get("interim")}
    running = {plain(g["gm"]) for g in gms.values() if not g["note"].startswith("Interim")}
    people = [c | {"record": record.get(c["name"])} for c in market["coaches"] if plain(c["name"]) not in held]
    return {"checked": market["checked"], "teams": teams, "coaches": people, "gms": [g for g in market["gms"] if plain(g["name"]) not in running],
            "sources": market["sources"], "tests": tests}


def run():
    read = lambda name: json.loads((DIR / name).read_text(encoding="utf-8"))
    market, now = read("coach_market.json"), read("coaches_now.json")
    with (DIR / "gms.csv").open(encoding="utf-8") as f:
        gms = {r["team"]: r for r in csv.DictReader(f)}
    names = {c["name"] for c in market["coaches"]}
    return combine(market, now["teams"], gms, records(sources.load("coaches"), names), read("coach_tests.json"))
