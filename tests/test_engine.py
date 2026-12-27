"""python -m pytest tests/test_engine.py"""
import json
from pathlib import Path

import numpy as np

from engine import data, features, model, season

TABLES = data.load()
HISTORY, _ = features.build_history(TABLES)
G = TABLES["games"]
SCOUTING = json.loads((Path(__file__).parent.parent / "site" / "data" / "scouting.json").read_text(encoding="utf-8"))


def test_no_betting_data():
    assert not [c for c in G.columns if any(b in c for b in data.BETTING)]


def test_swapping_teams_mirrors_probability():
    m = model.train(HISTORY)
    X = HISTORY[model.COLS].values[:200]
    assert np.allclose(m.prob(X), 1 - m.prob(-X))


def test_ratings_ignore_the_future():
    """Deleting every later game must not change an earlier game's features."""
    cut = HISTORY[HISTORY.season == 2023].iloc[100]
    day = G.set_index("game_id").gameday[cut.game_id]
    early, _ = features.build_history({**TABLES, "games": G[G.gameday <= day]})
    row = early.set_index("game_id").loc[cut.game_id]
    assert np.allclose(row[model.COLS].astype(float), cut[model.COLS].astype(float))


def test_seeding_matches_real_playoffs():
    for y in range(2020, 2026):
        g = G[(G.season == y) & G.home_score.notna()]
        res = [(r.home_team, r.away_team, .5 if r.home_score == r.away_score else float(r.home_score > r.away_score))
               for r in g[g.game_type == "REG"].itertuples()]
        st = season.Standings(res, np.random.default_rng(0))
        mine = {(s[i], s[7 - i]) for s in (st.seeds("AFC"), st.seeds("NFC")) for i in (1, 2, 3)}
        assert mine == {(r.home_team, r.away_team) for r in g[g.game_type == "WC"].itertuples()}, y


def test_locked_seeds_use_only_earlier_weeks():
    from engine.stakes import locked_teams
    assert locked_teams(G, 2024, 18) >= {"KC", "HOU"}
    hidden = G.copy()
    hidden.loc[(hidden.season == 2024) & (hidden.week >= 18), ["home_score", "away_score"]] = np.nan
    assert locked_teams(hidden, 2024, 18) == locked_teams(G, 2024, 18)


def test_scouting_board_is_complete():
    d = SCOUTING
    assert len(d["teams"]) == 32
    for p in d["positions"]:
        assert sorted(t[p]["rank"] for t in d["teams"].values()) == list(range(1, 33)), p
    if len(d["order"]) == 224:  # the league's own order adds compensatory picks
        for r in range(1, 8):
            assert sorted(o["from"] for o in d["order"] if o["round"] == r) == sorted(d["teams"])
    assert {o["owner"] for o in d["order"]} <= set(d["teams"])
    assert set(d["room"]["teams"]) == set(d["gms"]) == set(d["qbs"]) == set(d["teams"])
    assert all(p["end"] == d["season"] for p in d["free_agents"])


def test_every_team_has_a_plan():
    d = SCOUTING
    plans = d["plans"]["teams"]
    assert set(plans) == set(d["teams"])
    for t, x in plans.items():
        assert x["best"] not in x["ruled_out"], t
        assert 0.97 < sum(x["sure"].values()) < 1.03, t
        assert all(0 < w["title"] < 1 for w in x["ways"].values()), t
        assert not (x["playoffs"] >= .5 and x["best"] == "tear"), f"{t} told to tear down in a playoff race"
        assert len(x["sell"]) <= 3, t
    for year in range(5):   # one champion a year across the league
        assert abs(sum(x["ways"]["build"]["by_year"][year] for x in plans.values()) - 1) < .02
    # The formula should not need the rules above to talk teams out of a teardown.
    assert sum(max(x["ways"], key=lambda k: x["ways"][k]["points"]) == "tear" for x in plans.values()) <= 3


def test_direction_ties_keep_the_core():
    from scout.plan import choose, ruled_out
    way = lambda title: {"title": title, "points": title * 1e6}
    x = {"ways": {"build": way(.10), "retool": way(.103), "tear": way(.09), "allin": way(.08)}, "sure": {"build": .4, "retool": .6, "tear": 0, "allin": 0}, "ruled_out": []}
    assert choose(x) == {"best": "build", "close": True, "other": "retool"}
    x["ways"]["retool"], x["sure"] = way(.15), {"build": .1, "retool": .9, "tear": 0, "allin": 0}
    assert choose(x)["best"] == "retool" and not choose(x)["close"]
    assert "tear" in ruled_out(.84, [1, 2, 3]) and "tear" not in ruled_out(.1, [1, 2, 3])


def test_a_wrong_listed_starter_is_corrected_in_later_weeks_too():
    from engine.forecast import starters
    import pandas as pd
    week = pd.DataFrame([{"week": 16, "home_team": "MIA", "away_team": "LAC", "home_qb_id": "backup", "away_qb_id": "usual"}])
    espn = {"MIA": ["hurt", "real", "backup"], "LAC": ["usual", "other"]}
    assert starters(week, 16, espn, {"hurt"}) == {"MIA": ("backup", "real")}
    assert starters(week, 16, {}, set()) == {}


def test_quarterbacks_who_left_have_no_chance_to_start_next_year():
    from scout import form, sources
    year = SCOUTING["season"]
    qbs = form.quarterbacks(year, data.load(), sources.load("players"), sources.load("contracts"), first=year - 4, now={})
    assert len(qbs) == 32 and all(x["chance"] == 0 for x in qbs.values())
