"""python -m pytest tests/test_rooting.py"""
import numpy as np
import pandas as pd

from engine import rooting
from engine.season import DIVISIONS, TEAMS, simulate


def season(left):
    """A round robin inside each division, played twice, with the last `left` games still to come."""
    rows = [(f"{a}{b}", "REG", a, b, 20.0, 10.0) for ts in DIVISIONS.values() for a in ts for b in ts if a != b]
    g = pd.DataFrame(rows, columns=["game_id", "game_type", "home_team", "away_team", "home_score", "away_score"])
    g.loc[g.index[-left:], ["home_score", "away_score"]] = np.nan
    return g


def test_recording_the_seasons_changes_nothing_and_the_halves_add_up():
    g, runs = season(6), {}
    args = g, dict.fromkeys(g.game_id, .6), lambda *_: .5, 800
    plain, table = simulate(*args)[0], simulate(*args, runs=runs)[0]
    assert plain == table
    assert (np.sort(runs["slot"], 1) == np.arange(1, 33)).all()     # every season drafts all 32 teams once
    assert ((runs["seed"] > 0).sum(1) == 14).all()
    assert ((runs["slot"] > 18) == (runs["seed"] > 0)).all()        # playoff teams pick last
    for j, game in enumerate(runs["games"]):
        share = runs["home_won"][:, j].mean()
        for t, x in rooting.swings(runs, {t: [((t,), 0)] for t in TEAMS})[game].items():
            if "playoffs" in x:
                assert np.isclose(share * x["playoffs"][0] + (1 - share) * x["playoffs"][1], table[t]["playoffs"])


def test_a_finished_season_still_has_a_draft_order():
    g, runs = season(6).fillna(7.0), {}
    simulate(g, {}, lambda *_: .5, 20, runs=runs)
    assert (np.sort(runs["slot"], 1) == np.arange(1, 33)).all() and rooting.swings(runs, rooting.first_rounders(1900)) == {}


def test_every_first_round_pick_has_one_owner(tmp_path, monkeypatch):
    (tmp_path / "traded_picks_2027.csv").write_text("round,original,owner\n1,IND,NYJ\n1,DAL,DAL_OR_NYJ\n1,GB,DAL_OR_NYJ\n2,MIA,NYJ\n")
    monkeypatch.setattr(rooting, "BOARDS", tmp_path)
    own = rooting.first_rounders(2026)
    assert sorted(own["NYJ"]) == [(("DAL", "GB"), 0), (("IND",), 0), (("NYJ",), 0)]    # the better of the two
    assert own["DAL"] == [(("DAL", "GB"), 1)] and own["IND"] == own["GB"] == []
    assert sum(map(len, own.values())) == 32
