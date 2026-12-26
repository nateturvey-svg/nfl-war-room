"""python -m pytest test_engine.py   (or: python test_engine.py)"""
import numpy as np

from engine import data, features, model, season

TABLES = data.load()
HISTORY, _ = features.build_history(TABLES)
G = TABLES["games"]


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
    assert np.allclose(row[model.EXTRA_COLS].astype(float), cut[model.EXTRA_COLS].astype(float))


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


def test_game_day_changes_match_a_full_recalculation():
    import json
    from pathlib import Path
    from engine.gameday import adjust
    out = Path(__file__).parent / "output"
    d = json.loads((out / "latest.json").read_text(encoding="utf-8"))
    win = model.WinModel.load(out / "model.json")
    w = dict(zip(win.cols, win.coef))
    _, r = features.build_history(TABLES)
    p = next(p for p in d["predictions"] if p["week"] == d["week"])
    t = d["teams"][p["home"]]
    star = max((x for x in t["regulars"] if x["on_team"] and x["pos"] != "QB"), key=lambda x: x["off"])["id"]
    ids = lambda s, gone: {x["id"] for x in d["teams"][p[s]]["regulars"] if x["on_team"]} - gone
    new = adjust(p, w, {"home": (p["home_qb"], {star}), "away": (p["away_qb"], set())}, d["teams"])
    want = r.availability(p["home"], ids("home", {star}))[0] - r.availability(p["away"], ids("away", set()))[0]
    assert np.isclose(new["avail_off"], w["avail_off"] * want)
    assert np.isclose(new["qb_change"], p["push"]["qb_change"])


def test_every_stadium_is_on_the_map():
    from engine.situations import PLACES, miles, venue
    g = G[G.season >= 2015]
    assert {venue(r) for r in g.itertuples()} <= set(PLACES)
    assert 5200 < miles("SFO01", "LON02") < 5500


def test_scouting_board_is_complete():
    import json
    from pathlib import Path
    d = json.loads((Path(__file__).parent / "output" / "scouting.json").read_text(encoding="utf-8"))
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
    import json
    from pathlib import Path
    d = json.loads((Path(__file__).parent / "output" / "scouting.json").read_text(encoding="utf-8"))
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


if __name__ == "__main__":
    for n, f in list(globals().items()):
        if n.startswith("test_"):
            f()
            print("ok ", n)
