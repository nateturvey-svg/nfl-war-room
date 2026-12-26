"""python -m pytest test_outlook.py"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

from engine import outlook
from engine.season import DIVISIONS, TEAMS, simulate

ROOT = Path(__file__).parent
F = json.loads((ROOT / "output" / "latest.json").read_text(encoding="utf-8"))


def test_the_wobble_keeps_each_games_stated_chance():
    rng = np.random.default_rng(0)
    gap = rng.normal(0, outlook.WOBBLE, 400_000) - rng.normal(0, outlook.WOBBLE, 400_000)
    for p in (.1, .35, .5, .8, .95):
        assert abs(outlook.sigmoid(outlook.amp() * outlook.logit(p) + gap).mean() - p) < .01


def test_only_strength_goes_stale():
    push = {"elo": 1.0, "home": .2, "rest": .1, "locked": -.3}
    later = outlook.soften(push, 5)
    assert outlook.soften(push, 0) == push
    assert later["elo"] < 1 and {k: later[k] for k in ("home", "rest", "locked")} == {k: push[k] for k in ("home", "rest", "locked")}


def test_pushes_scores_and_chances_agree():
    for p in F["predictions"]:
        for chance, push in (("home_prob", "push"), ("extra_prob", "extra_push")):
            assert np.isclose(outlook.sigmoid(sum(p[push].values())), p[chance]), p["game_id"]
        assert (p["margin"] >= 0) == (p["home_prob"] >= .5) == (p["home_score"] > p["away_score"]), p["game_id"]
        assert 0 <= min(p["home_score"], p["away_score"]) and p["home_score"] + p["away_score"] < 80, p["game_id"]


def test_season_simulation_is_fair():
    """With every game a coin flip, each division still sends one winner and the odds add up."""
    rows = [(f"{a}{b}{k}", "REG", a, b, np.nan, np.nan) for ts in DIVISIONS.values() for a in ts for b in ts if a != b for k in range(2)]
    games = pd.DataFrame(rows, columns=["game_id", "game_type", "home_team", "away_team", "home_score", "away_score"])
    table, _ = simulate(games, dict.fromkeys(games.game_id, .5), lambda *_: .5, 400, wobble=outlook.WOBBLE)
    assert np.isclose(sum(t["champion"] for t in table.values()), 1)
    assert np.isclose(sum(t["playoffs"] for t in table.values()), 14)
    assert max(t["champion"] for t in table.values()) < .1
    assert set(table) == set(TEAMS)


def test_the_published_numbers_replay_a_playoff_game():
    """The browser rebuilds playoff chances from `sim`, so its pieces must be there and sane."""
    s = F["sim"]
    assert set(s["strength"]) == set(TEAMS) and set(s["fade"]) == set(outlook.ROUNDS)
    fades = [s["fade"][r] for r in outlook.ROUNDS]
    assert fades == sorted(fades, reverse=True) and 0 < fades[-1] <= fades[0] <= 1
    assert s["home"] > 0 and s["amp"] >= 1


def test_betting_lines_stay_out_of_the_model():
    for f in [*(ROOT / "engine").glob("*.py"), ROOT / "update.py"]:
        text = f.read_text(encoding="utf-8")
        assert "outside_check" not in text and "spread_line" not in text, f.name
    for f in ("latest.json", "model.json"):
        assert not any(w in (ROOT / "output" / f).read_text(encoding="utf-8") for w in ("spread_line", "moneyline", "favorites"))
