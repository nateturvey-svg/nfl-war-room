"""python -m pytest tests/test_locks.py"""
import json
from datetime import datetime, timedelta, timezone

import pandas as pd
import pytest

from engine import locks

UTC = timezone.utc
THU, SUN = "2026_17_A_B", "2026_17_C_D"


def games(**score):
    rows = [(THU, 17, "2026-12-31", "20:15", "B", "A"), (SUN, 17, "2027-01-03", "13:00", "D", "C"),
            ("2026_18_A_D", 18, "2027-01-10", None, "D", "A")]
    df = pd.DataFrame(rows, columns=["game_id", "week", "gameday", "gametime", "home_team", "away_team"])
    return df.assign(season=2026, home_score=[score.get(g) for g in df.game_id])


def forecast(made, prob=.6):
    return {"season": 2026, "updated": made.isoformat(), "predictions": [
        {"game_id": g.game_id, "week": g.week, "type": "REG", "home": g.home_team, "away": g.away_team, "date": g.gameday,
         "time": g.gametime, "neutral": False, "home_prob": prob, "home_qb": "H", "away_qb": "W"}
        for g in games().itertuples()]}


def read(folder, week=17):
    d = json.loads((folder / f"2026_week{week}.json").read_text())
    return {g["game_id"]: g["home_prob"] for g in d["games"]}, [g["game_id"] for g in d["missed"]]


def test_kickoff_is_converted_from_eastern_time():
    assert locks.kickoff("2026-12-31", "20:15") == datetime(2027, 1, 1, 1, 15, tzinfo=UTC)
    assert locks.kickoff("2026-09-13", "13:00") == datetime(2026, 9, 13, 17, tzinfo=UTC)  # daylight time
    assert locks.kickoff("2027-01-10", None) == datetime(2027, 1, 10, 14, tzinfo=UTC)


def test_updates_until_kickoff_then_freezes(tmp_path):
    tue, thu, fri = (datetime(2026, 12, 29, 15, tzinfo=UTC) + timedelta(days=d) for d in (0, 2, 3))
    locks.save(forecast(tue, .6), games(), tue, tmp_path)
    locks.save(forecast(thu, .7), games(), thu, tmp_path)
    assert read(tmp_path) == ({THU: .7, SUN: .7}, [])
    locks.save(forecast(fri, .9), games(**{THU: 20.0}), fri, tmp_path)
    assert read(tmp_path) == ({THU: .7, SUN: .9}, [])


@pytest.mark.parametrize("made,now", [
    (datetime(2027, 1, 1, 1, 20, tzinfo=UTC), datetime(2027, 1, 1, 1, 21, tzinfo=UTC)),   # both after kickoff, no score yet
    (datetime(2027, 1, 1, 1, 0, tzinfo=UTC), datetime(2027, 1, 1, 1, 16, tzinfo=UTC)),    # made in time, saved too late
])
def test_a_late_forecast_is_missed_not_saved(tmp_path, made, now):
    locks.save(forecast(made), games(), now, tmp_path)
    assert read(tmp_path) == ({SUN: .6}, [THU])
    locks.save(forecast(now), games(**{THU: 3.0}), now + timedelta(hours=9), tmp_path)
    assert read(tmp_path)[1] == [THU]


def test_older_forecast_never_replaces_a_newer_one(tmp_path):
    tue = datetime(2026, 12, 29, 15, tzinfo=UTC)
    locks.save(forecast(tue, .7), games(), tue, tmp_path)
    assert locks.save(forecast(tue - timedelta(days=1), .5), games(), tue, tmp_path) == []
    assert read(tmp_path)[0][SUN] == .7


def test_the_page_gets_the_saved_pick_even_if_the_forecast_changes_later(tmp_path):
    (tmp_path / "2026_week16.json").write_text(json.dumps({"games": [{"game_id": "a", "home_prob": .61}], "missed": []}))
    (tmp_path / "2026_week14.json").write_text(json.dumps({"games": [{"game_id": "old", "home_prob": .5}], "missed": []}))
    (tmp_path / "2026_week17.json").write_text(json.dumps({"games": [{"game_id": "b", "home_prob": .3}], "missed": []}))
    assert locks.picks(2026, tmp_path) == {"a": .61, "b": .3}


def test_a_postponed_game_does_not_block_the_next_week(tmp_path):
    tue = datetime(2027, 1, 5, 15, tzinfo=UTC)
    g = games(**{THU: 20.0})
    g.loc[g.game_id == SUN, "gameday"] = "2027-01-12"  # still Week 17, now after Week 18
    locks.save(forecast(tue), g, tue, tmp_path)
    assert read(tmp_path, 18)[0] == {"2026_18_A_D": .6}


def test_the_saved_files_are_honest():
    for f in locks.FOLDER.glob("*.json"):
        for g in json.loads(f.read_text(encoding="utf-8"))["games"]:
            assert g["saved_at"] < g["kickoff"], (f.name, g["game_id"])


def listed(made, prob, lists, out):
    f = forecast(made, prob)
    for p in f["predictions"]:
        p["lists"] = lists
    f["teams"] = {t: {"playoffs": prob, "champion": prob / 10, "regulars": [
        {"name": "Star", "out": out, "on_team": True, "off": .9, "def": 0}]} for t in "ABCD"}
    return f


def test_keeps_the_last_forecast_from_before_the_inactive_lists(tmp_path):
    at = lambda h, m=0: datetime(2027, 1, 3, h, m, tzinfo=UTC)   # kickoff is 18:00
    for made, prob, lists, out in ((at(12), .6, [], False), (at(14), .62, [], False), (at(16, 35), .55, ["D"], True),
                                   (at(16, 50), .5, ["D", "C"], True)):
        locks.save(listed(made, prob, lists, out), games(), made, tmp_path)
    g = next(g for g in locks.changes(2026, tmp_path) if g["game_id"] == SUN)
    assert g["home_prob"] == .5 and g["before"]["home_prob"] == .62 and g["before"]["saved_at"] == "2027-01-03T14:00Z"
    assert g["out"]["D"] == ["Star"] and g["before"]["out"]["D"] == [] and g["before"]["odds"]["D"]["playoffs"] == .62


def test_no_before_when_the_lists_were_already_in(tmp_path):
    made = datetime(2027, 1, 3, 17, tzinfo=UTC)
    locks.save(listed(made, .5, ["D"], True), games(), made, tmp_path)
    assert locks.changes(2026, tmp_path) == []
