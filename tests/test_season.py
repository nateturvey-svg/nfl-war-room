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
