"""Checks for the head coach and GM market: python -m pytest tests/test_coaches.py"""
import json

import pandas as pd
import pytest

from scout import coaches, league_update as u

MARKET = json.loads((coaches.DIR / "coach_market.json").read_text(encoding="utf-8"))


def person(name, interim=False):
    return {"name": name, "since": 2026, "interim": interim}


def combine(now, gms=None):
    return coaches.combine(MARKET, now, gms or {}, {})


def test_every_report_has_a_link_and_a_date():
    for t, x in MARKET["teams"].items():
        assert x["news"], t
        for text, name, url, day in x["news"]:
            assert text and name and url.startswith("https://") and day <= MARKET["checked"], t


def test_a_new_coach_takes_the_team_off_the_market():
    d = combine({"NYJ": person("Sean McDermott"), "DAL": person("Brian Schottenheimer")})
    assert d["teams"]["NYJ"]["hc"] == "hired" and d["teams"]["NYJ"]["news"] == []
    assert d["teams"]["DAL"]["hc"] == "doubt"
    assert "Sean McDermott" not in [c["name"] for c in d["coaches"]]


def test_vacant_and_interim_jobs_are_open():
    d = combine({"NYJ": person(None), "CHI": person("Somebody Else", True)})
    assert d["teams"]["NYJ"]["hc"] == d["teams"]["CHI"]["hc"] == "open"


def test_gm_jobs_follow_the_gm_file():
    now = {"IND": person("Shane Steichen"), "NO": person("Kellen Moore")}
    d = combine(now, {"IND": {"gm": "Ed Dodds", "note": "Interim since October 2026"}, "NO": {"gm": "Position open", "note": ""}})
    assert d["teams"]["IND"]["gm"] == d["teams"]["NO"]["gm"] == "open" and "Ed Dodds" in [g["name"] for g in d["gms"]]
    d = combine(now, {"IND": {"gm": "Glenn Cook", "note": "Hired January 2027, replacing Ed Dodds"}})
    assert d["teams"]["IND"]["gm"] == "hired" and "Glenn Cook" not in [g["name"] for g in d["gms"]]


def test_records_count_only_finished_regular_season_games():
    g = pd.DataFrame([("REG", 20, 10, "A", "B"), ("REG", 7, 7, "B", "A"), ("WC", 30, 0, "A", "B"), ("REG", None, None, "A", "B")],
                     columns=["game_type", "home_score", "away_score", "home_coach", "away_coach"])
    assert coaches.records(g, {"A"}) == {"A": [1, 0, 1]}


def test_reading_the_coach_table():
    row = "<tr><td>%s</td><td></td><td>%s</td><td>2026<sup>[3]</sup></td></tr>"
    page = lambda skip="": '<table class="wikitable">' + "".join(row % (k, "Vacant" if v == "NYJ" else "New Man (interim)" if v == "DAL" else "Some Coach [a]") for k, v in u.FULL.items() if v != skip) + "</table>"
    d = u.parse_coaches(page())
    assert d["NYJ"]["name"] is None and d["DAL"] == {"name": "New Man", "since": 2026, "interim": True} and d["KC"]["name"] == "Some Coach"
    with pytest.raises(ValueError):
        u.parse_coaches(page("KC"))
