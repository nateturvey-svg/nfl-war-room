"""What the media is saying about each team, for the site to test against its own numbers.

The claims in data/boards/narratives.json are kept by hand, each with a link and a date. The answers are worked out on
the page (site/features/narratives.js), so they change whenever the numbers do. Old claims stop being shown.
"""
import json
from datetime import date, timedelta

from .boards import DIR


def run(today=None):
    n = json.loads((DIR / "narratives.json").read_text(encoding="utf-8"))
    until = date.fromisoformat(n["checked"]) + timedelta(days=n["days"])
    fresh = (today or date.today()) <= until
    return {"checked": n["checked"], "until": until.isoformat(), "teams": n["teams"] if fresh else {},
            "close": json.loads((DIR / "close_games.json").read_text(encoding="utf-8"))}
