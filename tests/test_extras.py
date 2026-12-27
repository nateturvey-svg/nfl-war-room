"""Checks for scout/extras.py: python -m pytest tests/test_extras.py"""
import json
from datetime import date

import pandas as pd

from scout import extras

GAMES = [{"id": "a", "week": 1, "home": "NYJ", "away": "BUF", "hs": 20, "as": 17}, {"id": "b", "week": 1, "home": "KC", "away": "LV", "hs": 10, "as": 13},
         {"id": "c", "week": 2, "home": "NYJ", "away": "NE", "hs": None, "as": None}]
AFTER = [{"week": 1, "home": "NYJ", "away": "BUF", "home_prob": .4}, {"week": 1, "home": "KC", "away": "LV", "home_prob": .7}]


def test_only_predictions_stored_before_kickoff_count_as_saved():
    rows = extras.scorecard(GAMES, AFTER, {"a": {"home_prob": .55}}, {"a": -3.0})
    assert [(r["id"], r["saved"], r["prob"], r["margin"], r["line"]) for r in rows] == [("a", True, .55, 3, -3.0), ("b", False, .7, -3, None)]


def test_games_that_kicked_off_unsaved_are_listed(tmp_path, monkeypatch):
    monkeypatch.setattr(extras, "LOCKED", tmp_path)
    (tmp_path / "2026_week01.json").write_text(json.dumps({"games": [{"game_id": "a", "home_prob": .55}], "missed": [{"game_id": "b"}]}))
    assert extras.locked(2026) == ({"a": {"game_id": "a", "home_prob": .55}}, {"b"})
    assert extras.locked(2025) == ({}, set())


def test_changes_compare_with_the_latest_earlier_week(tmp_path):
    for k, d in (("2026_week14", "2026-12-08"), ("2026_week15", "2026-12-15"), ("2026_week16", "2026-12-22")):
        (tmp_path / f"{k}.json").write_text(json.dumps({"key": k, "date": d}))
    assert extras.changes({"key": "2026_week16", "date": "2026-12-26"}, tmp_path)["key"] == "2026_week15"
    assert extras.changes({"key": "2026_week14", "date": "2026-12-08"}, tmp_path) is None


def test_offseason_snapshots_are_kept_by_calendar_week():
    assert extras.key({"season": 2026, "week": 22, "predictions": []}, date(2027, 3, 10)) == "2026_off202710"
    assert extras.key({"season": 2026, "week": 3, "predictions": [1]}, date(2026, 9, 24)) == "2026_week03"


def test_rewinding_hides_everything_from_that_week_on():
    g = pd.DataFrame({"season": [2025, 2026, 2026, 2026], "week": [15, 14, 15, 19], "game_type": ["REG", "REG", "REG", "WC"], "home_score": [1., 2, 3, 4], "away_score": [0., 0, 0, 0]})
    w = pd.DataFrame({"season": [2026] * 3, "week": [14, 15, 16]})
    t = extras.rewind({"games": g, "team": w, "qb": w, "snaps": w, "roster": w, "injuries": w}, 2026, 15)
    assert t["games"].home_score.isna().tolist() == [False, False, True]
    assert t["team"].week.max() == 14 and t["roster"].week.max() == 15
    assert g.home_score.notna().all()


def test_betting_lines_stay_out_of_what_the_model_reads():
    from engine import data
    assert not [c for c in pd.read_parquet(data.CACHE / "games.parquet").columns if any(b in c for b in data.BETTING)]
