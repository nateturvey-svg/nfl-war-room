"""python -m pytest tests/test_wind.py"""
from datetime import datetime, timedelta, timezone

import pandas as pd

from engine import forecast, outlook, wind

NOW = datetime(2026, 12, 27, 12, tzinfo=timezone.utc)
GAMES = pd.DataFrame([("windy", "2026-12-27", "20:15", "BUF00", "Home"), ("calm", "2026-12-27", "13:00", "MIA00", "Home"),
                      ("dome", "2026-12-27", "13:00", "DET00", "Home"), ("abroad", "2026-12-27", "13:00", "JAX00", "Neutral"),
                      ("later", "2027-01-03", "13:00", "BUF00", "Home")], columns=["game_id", "gameday", "gametime", "stadium_id", "location"])


def weather(mph):
    """A stand-in for Open-Meteo: the same wind all day at each place it is asked about."""
    def get(url):
        weather.asked = url
        times = [(NOW.replace(hour=0) + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(72)]
        got = [{"hourly": {"time": times, "wind_speed_10m": [x] * 72}} for x in mph]
        return got if len(got) > 1 else got[0]
    return get


def test_only_open_air_games_in_the_next_days_get_a_forecast():
    assert wind.forecast(GAMES, NOW, weather([22, 6])) == {"windy": 22, "calm": 6}
    assert wind.forecast(GAMES[:1], NOW, weather([22])) == {"windy": 22}     # one place comes back without a list
    assert wind.forecast(GAMES[2:], NOW, None) == {}                         # nothing to ask, so nothing is asked


def test_hours_the_forecast_does_not_cover_count_as_no_forecast():
    hourly = {"time": ["2026-12-27T18:00"], "wind_speed_10m": [30]}
    assert wind.during(hourly, NOW.replace(hour=18)) is None


def test_wind_lowers_the_total_and_nothing_else():
    assert outlook.wind_cost(None) == outlook.wind_cost(outlook.CALM) == 0
    assert abs(outlook.wind_cost(outlook.CALM + 10) - outlook.WIND) < 1e-9
    m = outlook.ScoreModel()
    n = len(outlook.TOTAL_COLS)
    m.points, m.mean, m.sd, m.w = 13.0, [0] * n, [1] * n, pd.Series([45.0] + [0] * n).values
    both = dict.fromkeys(outlook.TOTAL_COLS, 0)
    still, blown = m.predict({"elo": .4}, both), m.predict({"elo": .4}, both, wind=25)
    assert still["margin"] == blown["margin"] and blown["home_score"] > blown["away_score"]
    assert still["home_score"] + still["away_score"] - blown["home_score"] - blown["away_score"] in (7, 8, 9)


def test_a_weather_outage_keeps_the_last_forecast(tmp_path, monkeypatch):
    def down(todo):
        raise OSError("down")
    monkeypatch.setattr(wind, "forecast", down)
    monkeypatch.setattr(forecast, "LATEST", tmp_path / "forecast.json")
    assert forecast.winds(None, True, lambda *_: None) == {}
    (tmp_path / "forecast.json").write_text('{"predictions": [{"game_id": "a", "wind": 18.0}, {"game_id": "b", "wind": null}]}')
    assert forecast.winds(None, True, lambda *_: None) == {"a": 18.0}
