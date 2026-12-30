"""python -m pytest tests/test_season.py"""
from datetime import date

from engine import data


def test_the_site_stays_on_last_season_until_the_new_one_has_data(tmp_path, monkeypatch):
    monkeypatch.setattr(data, "CACHE", tmp_path)
    july, september = date(2027, 7, 1), date(2027, 9, 7)
    assert data.calendar_season(date(2027, 5, 7)) == 2026 and data.calendar_season(july) == 2027
    assert data.current_season(july) == data.board_season(july) == 2026
    (tmp_path / "roster_2027.parquet").touch()  # rosters are out before Week 1, so it can be predicted
    assert data.current_season(september) == 2027 and data.board_season(september) == 2026
    (tmp_path / "qb_2027.parquet").touch()  # the first games have been played
    assert data.board_season(september) == 2027


def test_equal_records_are_ordered_by_easier_schedule_and_take_turns(monkeypatch, tmp_path):
    """After Week 16 of 2026 the Titans and Chargers were both 3-12, and the Titans had the easier schedule."""
    import numpy as np

    from engine.season import TEAMS, order_today
    from scout import build

    g = data.load()["games"]
    g = g[(g.season == 2026) & (g.week <= 16)]
    groups = order_today(g, np.random.default_rng(0))
    assert sorted(t for x in groups for t in x) == TEAMS
    assert groups[:3] == [["MIA"], ["TEN", "LAC"], ["IND", "PHI", "ARI", "ATL"]]    # as on NFL.com, December 29

    (tmp_path / "data" / "boards").mkdir(parents=True)
    monkeypatch.setattr(build, "ROOT", tmp_path)
    fake = {"teams": {t: dict(wins=i, playoffs=i, conf_game=0, super_bowl=0, champion=i) for i, t in enumerate(TEAMS)}}
    order = build.draft_order(2026, fake, g)
    top = lambda r: [o["from"] for o in order if o["round"] == r][:3]
    assert top(1) == top(3) == ["MIA", "TEN", "LAC"] and top(2) == ["MIA", "LAC", "TEN"]
    early = build.draft_order(2026, fake, g[g.week <= 5])    # too soon for the standings, so the forecast decides
    assert [o["from"] for o in early[:32]] == TEAMS


def test_playoff_losers_pick_by_the_round_they_went_out():
    import numpy as np

    from engine.season import order_today
    g = data.load()["games"]
    order = [t for x in order_today(g[g.season == 2025], np.random.default_rng(0)) for t in x]
    sb = g[(g.season == 2025) & (g.game_type == "SB")].iloc[0]
    winner, loser = (sb.home_team, sb.away_team) if sb.home_score > sb.away_score else (sb.away_team, sb.home_team)
    assert order[-2:] == [loser, winner]
