"""python -m pytest tests/test_inactives.py"""
from datetime import datetime, timezone

import pytest

from engine import inactives

UTC = timezone.utc
SOON = datetime(2026, 12, 26, 20, 5, tzinfo=UTC)    # 85 minutes before a 4:30 PM Eastern kickoff
FORECAST = {"season": 2026, "predictions": [{"game_id": "g", "week": 16, "type": "REG", "date": "2026-12-26", "time": "16:30",
                                             "home": "WAS", "away": "LA"}]}


def espn(now, last, hurt=(), qbs=(20, 21)):
    """A stand-in for ESPN. now/last: team code -> players not playing, this week and last week."""
    def get(url):
        if "scoreboard" in url:
            week = url.rsplit("=", 1)[1]
            return {"events": [{"id": week, "date": "", "competitions": [{"competitors": [
                {"team": {"id": c, "abbreviation": c}} for c in ("WSH", "LAR")]}]}]}
        if "depthcharts" in url:
            order = [{"rank": n, "athlete": {"$ref": f"http://espn/athletes/{i}?lang=en"}} for n, i in enumerate(qbs, 1)]
            return {"items": [{"positions": {"qb": {"athletes": order[::-1]}}}]}
        if "summary" in url:
            return {"injuries": [{"injuries": [{"status": "Out", "athlete": {"id": str(i)}} for i in hurt]}]}
        out = (now if "/events/16/" in url else last)[url.split("competitors/")[1].split("/")[0]]
        return {"entries": [{"playerId": i, "displayName": f"P{i}", "didNotPlay": i in out} for i in range(1, 50)]}
    return get


def run(tmp_path, now, last, at=SOON, hurt=(), qbs=(20, 21)):
    return inactives.check(FORECAST, at, tmp_path, espn(now, last, hurt, qbs), log=lambda *_: None)


LAST = {"WSH": {1, 2, 3}, "LAR": {4, 5, 60}}


def test_last_weeks_list_is_not_mistaken_for_a_new_one(tmp_path):
    assert run(tmp_path, {"WSH": {1, 2, 3}, "LAR": {4, 5}}, LAST) == []   # player 60 has since left the team
    assert inactives.read(2026, 16, tmp_path)["teams"] == {}


def test_a_new_list_is_saved_once_and_corrected_later(tmp_path):
    now = {"WSH": {1, 2, 9}, "LAR": {4, 5}}
    assert run(tmp_path, now, LAST) == ["WAS"]
    assert run(tmp_path, now, LAST) == []
    assert run(tmp_path, {**now, "WSH": {1, 2, 9, 10}}, LAST) == ["WAS"]
    assert [p["espn_id"] for p in inactives.read(2026, 16, tmp_path)["teams"]["WAS"]["out"]] == [9, 10]


def test_leftovers_from_last_week_are_unsure_unless_ruled_out(tmp_path):
    # Player 1 was last week's backup quarterback and starts today; player 2 really is hurt again.
    run(tmp_path, {"WSH": {1, 2, 9}, "LAR": {4, 5}}, LAST, hurt=[2])
    team = inactives.read(2026, 16, tmp_path)["teams"]["WAS"]
    assert [p["espn_id"] for p in team["out"]] == [2, 9] and [p["espn_id"] for p in team["unsure"]] == [1]


def test_a_second_look_near_kickoff_always_updates_once(tmp_path):
    now, late = {"WSH": {1, 2, 9}, "LAR": {4, 5}}, datetime(2026, 12, 26, 21, 0, tzinfo=UTC)
    run(tmp_path, now, LAST)
    assert run(tmp_path, now, LAST, late) == ["WAS"]
    assert run(tmp_path, now, LAST, late) == []


def test_a_new_starting_quarterback_is_saved(tmp_path):
    now = {"WSH": {1, 2, 9}, "LAR": {4, 5}}
    run(tmp_path, now, LAST)
    assert run(tmp_path, now, LAST, qbs=(21, 20)) == ["WAS"]
    assert inactives.read(2026, 16, tmp_path)["teams"]["WAS"]["qbs"] == [21, 20]


@pytest.mark.parametrize("at", [datetime(2026, 12, 26, 19, 40, tzinfo=UTC), datetime(2026, 12, 26, 21, 31, tzinfo=UTC)])
def test_only_looks_in_the_last_100_minutes(tmp_path, at):
    assert run(tmp_path, {"WSH": {9, 8}, "LAR": {9, 8}}, LAST, at) == []


def test_an_empty_or_huge_list_is_ignored(tmp_path):
    assert run(tmp_path, {"WSH": set(), "LAR": set(range(1, 45))}, LAST) == []


def test_playoff_weeks():
    assert inactives.espn_week(19, "WC") == (3, 1) and inactives.espn_week(22, "SB") == (3, 5)


def test_watch_starts_updates_survives_errors_and_hands_over():
    now, started = [datetime(2026, 12, 26, 14, 0, tzinfo=UTC)], []
    looks = iter([[], ["LA"], OSError("ESPN is down"), ["WAS"]])

    def look(forecast, at):
        x = next(looks, [])
        if isinstance(x, Exception):
            raise x
        return x

    def sleep(seconds):
        now[0] += inactives.timedelta(seconds=seconds)

    go = lambda: inactives.watch(FORECAST, inactives.timedelta(hours=8), lambda: now[0], sleep,
                                 lambda w, **k: started.append(w), look, lambda *_: None, lambda: over)
    over = {p["game_id"] for p in FORECAST["predictions"]}
    go()
    assert started == ["gameday.yml"] and now[0] == datetime(2026, 12, 26, 19, 30, tzinfo=UTC)
    go()     # the fresh run carries on until kickoff at 21:30, then stops
    assert started == ["gameday.yml", "site.yml", "site.yml"] and now[0] <= datetime(2026, 12, 26, 21, 36, tzinfo=UTC)


def test_watch_waits_for_the_last_final_score():
    p = FORECAST["predictions"][0]
    start = inactives.kickoff(p["date"], p["time"])
    now, started = [start + inactives.timedelta(minutes=1)], []

    def sleep(seconds):
        now[0] += inactives.timedelta(seconds=seconds)

    def scored():
        return {p["game_id"]} if now[0] > start + inactives.timedelta(hours=3) else set()

    inactives.watch({**FORECAST, "predictions": [p]}, inactives.timedelta(hours=8), lambda: now[0], sleep,
                    lambda w, **k: started.append((w, k)), lambda *_: [], lambda *_: None, scored)
    assert started == [("site.yml", {"results": "true"})]
    assert inactives.timedelta(hours=3) < now[0] - start < inactives.timedelta(hours=3, minutes=15)


def test_a_score_that_never_comes_is_left_to_the_morning():
    p = FORECAST["predictions"][0]
    start = inactives.kickoff(p["date"], p["time"])
    f = {**FORECAST, "predictions": [p]}
    assert inactives.pause(f, start + inactives.timedelta(hours=11), inactives.timedelta(hours=8)) == inactives.EVERY
    assert inactives.pause(f, start + inactives.timedelta(hours=13), inactives.timedelta(hours=8)) is None
