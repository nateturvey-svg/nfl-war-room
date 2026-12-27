"""Keep what the site said before each game: python -m engine.locks

Every refresh saves its forecast for the coming week in
data/predictions/{season}_week{NN}.json. A game's line can still change while
new injury news comes in, but it freezes at kickoff and is never touched again.
Once a team posts its inactive list, the last line from before any list is kept
under "before", so the effect of the news can be seen: win chance, expected
score, who is out and both teams' season odds. The same goes to
site/data/changes.json for the page.

The playoff bracket is kept the same way, in data/predictions/{season}_bracket.json:
saved once the field is set, and frozen when the first playoff game kicks off.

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
KEEP = ("game_id", "type", "home", "away", "date", "time", "neutral", "home_prob", "home_qb", "away_qb", "inactives", "lists",
        "home_score", "away_score", "margin", "wind")
BEFORE = ("home_prob", "home_score", "away_score", "margin", "home_qb", "away_qb", "odds", "out", "saved_at")


def kickoff(day, clock):
    """Kickoff in UTC. Schedule times are Eastern; with no time set yet, assume the earliest slot (9 AM)."""
    at = time.fromisoformat(clock) if isinstance(clock, str) and clock else time(9)
    return datetime.combine(datetime.fromisoformat(day).date(), at, EASTERN).astimezone(timezone.utc)


def iso(t):
    return t.isoformat(timespec="minutes").replace("+00:00", "Z")


def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def around(forecast, p):
    """Both teams' season odds and the regulars who won't play, as things stand in this forecast."""
    odds, out = {}, {}
    for t in (p["home"], p["away"]):
        team = forecast.get("teams", {}).get(t)
        if team:
            odds[t] = {k: round(team[k], 4) for k in ("playoffs", "champion")}
            out[t] = [r["name"] for r in team["regulars"] if (r["out"] or not r["on_team"]) and max(r["off"], r["def"]) >= .15]
    return {"odds": odds, "out": out}


def keep_before(line, old):
    """Add the last line from before the inactive lists, if this one has them and there was one."""
    if not line["lists"] or not old:
        return line
    before = old.get("before") or (None if old.get("lists") else {k: old[k] for k in BEFORE if k in old})
    return line | {"before": before} if before else line


def save(forecast, games, now=None, folder=FOLDER):
    """Save the coming week's predictions. Returns the files that changed.

    forecast: the latest forecast (site/data/forecast.json)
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
            line["lists"] = line["lists"] or []
            fresh.setdefault(p["week"], {})[p["game_id"]] = line | around(forecast, p) | {"kickoff": iso(start), "saved_at": iso(made)}

    files = {int(f.stem[-2:]): f for f in folder.glob(f"{season}_week*.json")}
    changed = []
    for week in sorted(set(files) | set(fresh)):
        f = folder / f"{season}_week{week:02d}.json"
        old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"games": [], "missed": []}
        saved = {g["game_id"]: g for g in old["games"]}
        for gid, line in fresh.get(week, {}).items():
            if gid not in saved or when(saved[gid]["saved_at"]) <= made:
                saved[gid] = keep_before(line, saved.get(gid))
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


def changes(season, folder=FOLDER):
    """Every game this season that has a before and an after, newest first."""
    out = []
    for f in sorted(folder.glob(f"{season}_week*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        out += [{"week": d["week"], **g} for g in d["games"] if g.get("before")]
    return sorted(out, key=lambda g: g["kickoff"], reverse=True)


def picks(season, folder=FOLDER, weeks=2):
    """The saved win chance of every game in the latest weeks. This week shows these beside the live ones, so the
    pregame pick on the page is the one that gets scored, even if the forecast is made again after kickoff."""
    files = sorted(folder.glob(f"{season}_week*.json"))[-weeks:]
    return {g["game_id"]: g["home_prob"] for f in files for g in json.loads(f.read_text(encoding="utf-8"))["games"]}


def save_bracket(forecast, games, now=None, folder=FOLDER):
    """Save my playoff bracket until the first playoff game kicks off. Returns the saved bracket, if there is one."""
    now = now or datetime.now(timezone.utc)
    made, season, cup = when(forecast["updated"]), forecast["season"], forecast.get("bracket")
    f = folder / f"{season}_bracket.json"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
    slate = games[(games.season == season) & (games.game_type != "REG")]
    first = min((kickoff(g.gameday, g.gametime) for g in slate.itertuples()), default=None)
    begun = slate.home_score.notna().any() or (first and max(made, now) >= first)
    if cup and cup["set"] and not begun and not (old and when(old["saved_at"]) > made):
        new = {"season": season, "saved_at": iso(made), "seeds": cup["seeds"], "champion": cup["champion"],
               "games": [{k: g[k] for k in ("round", "conf", "home", "away", "home_prob", "winner")} for g in cup["games"]]}
        if not old or any(new[k] != old[k] for k in ("seeds", "games")):
            folder.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps(new, indent=1) + "\n", encoding="utf-8")
            old = new
    return old


if __name__ == "__main__":
    import pandas as pd

    latest = json.loads((ROOT / "site" / "data" / "forecast.json").read_text(encoding="utf-8"))
    slate = pd.read_parquet(ROOT / "data" / "cache" / "games.parquet")
    files = save(latest, slate)
    (ROOT / "site" / "data" / "saved_bracket.json").write_text(json.dumps(save_bracket(latest, slate), separators=(",", ":")), encoding="utf-8")
    (ROOT / "site" / "data" / "changes.json").write_text(
        json.dumps({"season": latest["season"], "games": changes(latest["season"])}, separators=(",", ":")), encoding="utf-8")
    (ROOT / "site" / "data" / "saved_picks.json").write_text(json.dumps(picks(latest["season"]), separators=(",", ":")), encoding="utf-8")
    print("Saved " + ", ".join(f.name for f in files) if files else "Nothing new to save before kickoff")
