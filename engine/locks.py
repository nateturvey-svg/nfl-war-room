"""Keep what the site said before each game: python -m engine.locks

Every refresh saves its forecast for the coming week in
data/predictions/{season}_week{NN}.json. A game's line can still change while
new injury news comes in, but it freezes at kickoff and is never touched again.
A game that kicked off with nothing saved is listed under "missed", so it can't
be passed off later as a real prediction.
"""
import json
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / "data" / "predictions"
EASTERN = ZoneInfo("America/New_York")
AHEAD = timedelta(days=7)  # going by date, not week, so one postponed game can't hold up the next week's
KEEP = ("game_id", "type", "home", "away", "date", "time", "neutral", "home_prob", "extra_prob", "home_qb", "away_qb", "inactives")


def kickoff(day, clock):
    """Kickoff in UTC. Schedule times are Eastern; with no time set yet, assume the earliest slot (9 AM)."""
    at = time.fromisoformat(clock) if isinstance(clock, str) and clock else time(9)
    return datetime.combine(datetime.fromisoformat(day).date(), at, EASTERN).astimezone(timezone.utc)


def iso(t):
    return t.isoformat(timespec="minutes").replace("+00:00", "Z")


def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def save(forecast, games, now=None, folder=FOLDER):
    """Save the coming week's predictions. Returns the files that changed.

    forecast: the latest forecast (output/latest.json or site/data/forecast.json)
    games:    the season schedule, used for current kickoff times and missed games
    """
    now = now or datetime.now(timezone.utc)
    made, season = when(forecast["updated"]), forecast["season"]
    slate = games[games.season == season]
    starts = {g.game_id: kickoff(g.gameday, g.gametime) for g in slate.itertuples()}
    scored = set(slate[slate.home_score.notna()].game_id)

    fresh = {}
    for p in forecast["predictions"]:
        start = starts.get(p["game_id"])
        # Both must come before kickoff: when the forecast was made, and when it is being saved.
        if start and p["game_id"] not in scored and max(made, now) < start <= now + AHEAD:
            line = {k: round(p[k], 4) if isinstance(p.get(k), float) else p.get(k) for k in KEEP}
            fresh.setdefault(p["week"], {})[p["game_id"]] = line | {"kickoff": iso(start), "saved_at": iso(made)}

    files = {int(f.stem[-2:]): f for f in folder.glob(f"{season}_week*.json")}
    changed = []
    for week in sorted(set(files) | set(fresh)):
        f = folder / f"{season}_week{week:02d}.json"
        old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"games": [], "missed": []}
        saved = {g["game_id"]: g for g in old["games"]}
        for gid, line in fresh.get(week, {}).items():
            if gid not in saved or when(saved[gid]["saved_at"]) <= made:
                saved[gid] = line
        missed = {g["game_id"]: g for g in old["missed"] if g["game_id"] not in saved}
        for g in slate[slate.week == week].itertuples():
            if g.game_id not in saved and starts[g.game_id] <= now:
                missed.setdefault(g.game_id, {"game_id": g.game_id, "home": g.home_team, "away": g.away_team,
                                              "kickoff": iso(starts[g.game_id])})
        order = lambda d: sorted(d.values(), key=lambda g: (g["kickoff"], g["game_id"]))
        new = {"games": order(saved), "missed": order(missed)}
        if new != {k: old[k] for k in new}:
            folder.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps({"season": season, "week": week, "locked_at": iso(now), **new}, indent=1) + "\n",
                         encoding="utf-8")
            changed.append(f)
    return changed


if __name__ == "__main__":
    import pandas as pd

    latest = json.loads((ROOT / "site" / "data" / "forecast.json").read_text(encoding="utf-8"))
    files = save(latest, pd.read_parquet(ROOT / "data" / "cache" / "games.parquet"))
    print("Saved " + ", ".join(f.name for f in files) if files else "Nothing new to save before kickoff")
