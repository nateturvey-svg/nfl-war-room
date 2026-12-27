"""python -m pytest tests/test_parlay.py"""
from datetime import datetime, timedelta, timezone

import pandas as pd
import pytest

from scout import parlay

SUN = datetime(2027, 1, 3, 18, tzinfo=timezone.utc)   # 1 PM Eastern
GAMES = [("G1", "A", "B", "13:00", .8), ("G2", "C", "D", "13:00", .3), ("G3", "E", "F", "16:25", .6), ("G4", "G", "H", "20:20", .55)]


def forecast(**prob):
    return {"season": 2026, "week": 17, "predictions": [
        {"game_id": g, "week": 17, "type": "REG", "home": h, "away": a, "date": "2027-01-03", "time": t, "home_prob": prob.get(g, p)}
        for g, h, a, t, p in GAMES]}


def scores(**s):
    return pd.DataFrame([{"game_id": g, "home_team": h, "home_score": s.get(g, (None, None))[0], "away_score": s.get(g, (None, None))[1]}
                         for g, h, a, t, p in GAMES])


def espn(url, price="-150"):
    side = lambda t, s: {"homeAway": s, "team": {"abbreviation": t}}
    return {"events": [{"competitions": [{"competitors": [side(h, "home"), side(a, "away")], "odds": [
        {"provider": {"name": "DraftKings"}, "moneyline": {"home": {"close": {"odds": price}}, "away": {"close": {"odds": "EVEN"}}}}]}]}
        for _, h, a, _, _ in GAMES]}


def teams(weeks):
    return [x["team"] for x in weeks[-1]["legs"]]


def test_picks_come_from_win_chances_not_prices():
    for price in ("-150", "+900", "OFF"):
        assert teams(parlay.update(forecast(), scores(), [], SUN - timedelta(days=1), lambda u: espn(u, price))) == ["A", "D", "E"]


def test_follows_the_news_until_the_first_kickoff_then_freezes():
    w = parlay.update(forecast(), scores(), [], SUN - timedelta(days=1), espn)
    w = parlay.update(forecast(G4=.9), scores(), w, SUN - timedelta(hours=1), espn)
    assert teams(w) == ["G", "A", "D"]
    assert teams(parlay.update(forecast(G3=.99), scores(), w, SUN, espn)) == ["G", "A", "D"]


def test_games_that_started_cannot_be_picked():
    assert parlay.update(forecast(), scores(), [], SUN, espn) == []   # two left is too few


def test_no_prices_still_leaves_the_picks():
    def down(url):
        raise OSError("down")
    w = parlay.update(forecast(), scores(), [], SUN - timedelta(days=1), down)
    assert teams(w) == ["A", "D", "E"] and all(x["price"] is None for x in w[0]["legs"])
    w = parlay.update(forecast(), scores(), w, SUN - timedelta(hours=5), espn)
    assert [x["price"] for x in w[0]["legs"]] == [-150, 100, -150]
    assert [x["price"] for x in parlay.update(forecast(), scores(), w, SUN - timedelta(hours=2), down)[0]["legs"]] == [-150, 100, -150]


@pytest.mark.parametrize("final,result", [
    ({"G1": (20, 10), "G2": (10, 20), "G3": (20, 10)}, "won"),
    ({"G1": (10, 20)}, "lost"),                                  # one miss settles it
    ({"G1": (20, 10), "G2": (10, 20)}, None),
    ({"G1": (20, 20), "G2": (10, 20), "G3": (20, 10)}, "won"),   # a tie drops out
])
def test_grading(final, result):
    w = parlay.update(forecast(), scores(), [], SUN - timedelta(days=1), espn)
    assert parlay.update(forecast(), scores(**final), w, SUN + timedelta(days=2), espn)[0]["result"] == result


def test_odds_arithmetic():
    assert [parlay.decimal(x) for x in ("-200", "+150", "EVEN", 100, "OFF", None, "0")] == [1.5, 2.5, 2, 2, None, None, None]
