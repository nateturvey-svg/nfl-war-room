"""python -m pytest tests/test_bracket.py"""
import json
from datetime import datetime, timezone

import pandas as pd
import pytest

from engine import bracket, data, locks
from engine.season import simulate

UTC = timezone.utc


@pytest.fixture(scope="module")
def last_season():
    g = pd.read_parquet(data.CACHE / "games.parquet")
    return g[g.season == 2025].copy()


def even(*_):
    return .5


def unplay(g, types):
    g = g.copy()
    g.loc[g.game_type.isin(types), ["home_score", "away_score"]] = None
    return g


def test_a_finished_season_gives_the_real_bracket(last_season):
    b = bracket.fill(last_season, {}, even)
    real = last_season[last_season.game_type != "REG"]
    assert b["set"] and all(g["over"] for g in b["games"])
    assert {(g["round"], g["home"], g["away"]) for g in b["games"]} == set(zip(real.game_type, real.home_team, real.away_team))
    assert b["champion"] == "SEA"


def test_scheduled_games_use_their_own_chance_and_the_favorite_moves_on(last_season):
    g = unplay(last_season[last_season.game_type.isin(["REG", "WC", "DIV"])], ["DIV"])
    b = bracket.fill(g, dict.fromkeys(g[g.game_type == "DIV"].game_id, .2), even)
    for x in b["games"]:
        if x["round"] == "DIV":
            assert x["home_prob"] == .2 and x["winner"] == x["away"] and not x["over"]
    left = g[~g.game_type.isin(["REG", "WC"])]
    table, _ = simulate(g, dict.fromkeys(left.game_id, .5), even, 200)
    assert sum(t["divisional"] for t in table.values()) == 8          # the wild card results are facts
    for t in table.values():
        assert t["playoffs"] >= t["divisional"] >= t["conf_game"] >= t["super_bowl"] >= t["champion"]


def test_the_field_is_not_set_while_games_are_left(last_season):
    g = last_season[last_season.game_type == "REG"].copy()
    g.loc[g.week == 18, ["home_score", "away_score"]] = None
    b = bracket.fill(g, dict.fromkeys(g[g.week == 18].game_id, .6), even)
    assert not b["set"] and len(b["games"]) == 13


def test_my_bracket_freezes_at_the_first_playoff_kickoff(tmp_path, last_season):
    reg, wc = last_season[last_season.game_type == "REG"], unplay(last_season[last_season.game_type.isin(["REG", "WC"])], ["WC"])
    first = min(locks.kickoff(g.gameday, g.gametime) for g in wc[wc.game_type == "WC"].itertuples())
    at = lambda h: first + pd.Timedelta(hours=h).to_pytimedelta()
    said = lambda p, h, done=True: {"season": 2025, "updated": at(h).isoformat(), "bracket": {
        **bracket.fill(reg, {}, lambda *_: p), "set": done}}
    keep = lambda p, h, g=wc, done=True, late=0: locks.save_bracket(said(p, h, done), g, at(h + late), tmp_path)
    assert keep(.6, -200, reg, done=False) is None
    a = keep(.6, -100, reg)                                       # before the league has posted the games
    b = keep(.4, -2)
    assert a["games"] != b["games"]
    assert keep(.6, -50) == b                                     # an older forecast
    assert keep(.6, -1, late=2) == b and keep(.6, 5) == b         # saved or made too late
    assert keep(.6, -1, last_season) == b                         # a game has a score
    assert json.loads((tmp_path / "2025_bracket.json").read_text()) == b


def test_a_bracket_made_after_kickoff_is_never_saved(tmp_path, last_season):
    f = {"season": 2025, "updated": datetime(2026, 2, 1, tzinfo=UTC).isoformat(), "bracket": bracket.fill(last_season, {}, even)}
    assert locks.save_bracket(f, last_season, datetime(2026, 2, 1, tzinfo=UTC), tmp_path) is None
