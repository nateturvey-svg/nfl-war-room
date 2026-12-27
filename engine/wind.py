"""Wind forecasts for the coming games, from Open-Meteo (free, no key, no sign-up).

Only the expected total points use this. Wind didn't help pick winners, even by
playing style (see REJECTED in backtests/win_model.py), so the win chance never sees it.

Covers open-air home stadiums. Domes and retractable roofs are left out, since roofs
are usually shut in bad weather, and so are games at neutral sites.
"""
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from .locks import kickoff

URL = "https://api.open-meteo.com/v1/forecast"
PLACES = {   # nflverse stadium_id -> latitude, longitude
    "BAL00": (39.278, -76.623), "BOS00": (42.091, -71.264), "BUF00": (42.774, -78.787), "BUF01": (42.774, -78.787),
    "CAR00": (35.226, -80.853), "CHI98": (41.862, -87.617), "CIN00": (39.095, -84.516), "CLE00": (41.506, -81.699),
    "DEN00": (39.744, -105.020), "GNB00": (44.501, -88.062), "JAX00": (30.324, -81.637), "KAN00": (39.049, -94.484),
    "MIA00": (25.958, -80.239), "NAS00": (36.166, -86.771), "NYC01": (40.813, -74.074), "PHI00": (39.901, -75.168),
    "PIT00": (40.447, -80.016), "SEA00": (47.595, -122.332), "SFO01": (37.403, -121.970), "TAM00": (27.976, -82.503),
    "WAS00": (38.908, -76.864),
}
HOURS = 3      # kickoff to roughly the end of the game
DAYS = 3       # further out than this, past forecasts said too little about the real wind to help


def _get(url, waits=(5, 20, 0)):
    """The free service limits calls per minute, and GitHub's computers share that limit, so try again after a pause."""
    for wait in waits:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "nfl-predictor"}), timeout=60) as r:
                return json.loads(r.read())
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def during(hourly, start, name="wind_speed_10m"):
    """Average of the hourly values while the game is on, or None if they don't cover it."""
    first = start.replace(minute=0, second=0, microsecond=0)
    at = dict(zip(hourly["time"], hourly[name]))
    got = [at.get((first + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M")) for h in range(HOURS + 1)]
    return None if None in got else sum(got) / len(got)


def forecast(games, now=None, get=_get):
    """game_id -> forecast wind in mph, for open-air games within DAYS of kickoff or under way."""
    now = now or datetime.now(timezone.utc)
    soon = {}
    for g in games.itertuples():
        start = kickoff(g.gameday, g.gametime)
        if g.stadium_id in PLACES and g.location != "Neutral" and now - timedelta(hours=6) < start <= now + timedelta(days=DAYS):
            soon[g.game_id] = (g.stadium_id, start)
    if not soon:
        return {}
    spots = sorted({s for s, _ in soon.values()})
    q = {"latitude": ",".join(str(PLACES[s][0]) for s in spots), "longitude": ",".join(str(PLACES[s][1]) for s in spots),
         "hourly": "wind_speed_10m", "wind_speed_unit": "mph", "timezone": "GMT", "past_days": 1, "forecast_days": DAYS + 2}
    got = get(f"{URL}?{urllib.parse.urlencode(q)}")
    hourly = {s: x["hourly"] for s, x in zip(spots, got if isinstance(got, list) else [got])}
    winds = {gid: during(hourly[s], start) for gid, (s, start) in soon.items()}
    return {gid: round(w, 1) for gid, w in winds.items() if w is not None}
