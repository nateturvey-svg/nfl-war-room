"""python -m pytest tests/test_list_check.py"""
import pandas as pd

from engine import list_check

GAMES = pd.DataFrame([{"game_id": "2026_16_TB_ATL", "home_score": 20, "home_qb_name": "Daniel Jones", "away_qb_name": "Baker Mayfield"}])
ROSTER = pd.DataFrame([{"season": 2026, "week": 16, "team": "ATL", "status": s, "gsis_id": i, "full_name": n} for i, n, s in
                       [("a", "Daniel Jones", "ACT"), ("b", "Hurt One", "INA"), ("c", "Hurt Two", "INA")]])
SAVED = {"season": 2026, "week": 16, "teams": {t: {"game_id": "2026_16_TB_ATL", "out": [{"espn_id": 1, "name": "Jones"}, {"espn_id": 2, "name": "One"}]}
                                               for t in ("ATL", "TB")}}


def test_grades_a_list_once_the_official_one_is_out():
    rows = list_check.grade(SAVED, GAMES, ROSTER, {"2026_16_TB_ATL": {"home_qb": "Andy Dalton"}}, {1: "a", 2: "b"})
    assert len(rows) == 1                       # Tampa Bay's official list isn't known yet
    r = rows[0]
    assert r["wrongly_out"] == ["Jones"] and r["missed"] == ["Hurt Two"] and r["caught"] == 1 and not r["qb_right"]
