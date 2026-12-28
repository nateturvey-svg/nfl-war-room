"""Game-day inactive lists, from ESPN: python -m engine.inactives

Teams name their inactive players 90 minutes before kickoff. This looks at
games about to start and saves each new list in
data/inactives/{season}_week{NN}.json, where engine/forecast.py picks it up.

Before a list is posted, ESPN shows last week's instead, so a list only counts
once it differs from the team's previous one. In the rare week a team sits
exactly the same players, the regular injury report stays in use.

Even after it is posted, ESPN keeps last week's names marked alongside the new
ones: players who sat last week, and backups who dressed but never got in. So
only a new name, or one ESPN also lists as out injured, counts as out. The other
leftovers go under "unsure" and keep whatever the injury report says.

Each list is saved with ESPN's quarterback order, because the schedule's listed
starter can be wrong. Both are read again in the last 35 minutes before kickoff,
and that second look always starts an update.
"""
import argparse
import csv
import io
import json
import os
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .locks import iso, kickoff

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / "data" / "inactives"
BOARD = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates={season}&seasontype={kind}&week={week}"
ROSTER = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{event}/competitions/{event}/competitors/{team}/roster?limit=200"
INJURIES = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event={event}"
DEPTH = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/{season}/teams/{team}/depthcharts"
CODES = {"WSH": "WAS", "LAR": "LA"}   # ESPN's team code -> ours
BEFORE = timedelta(minutes=100)       # lists come out 90 minutes ahead
FINAL = timedelta(minutes=35)         # the second look
EVERY = 300                           # seconds between looks
SHIFT = timedelta(hours=5, minutes=30)  # GitHub ends a job after six hours
SHORTEST = timedelta(hours=2, minutes=30)  # no game is over sooner
GIVE_UP = timedelta(hours=12)
RESULTS = "https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv"
SIZE = range(2, 17)                   # a list outside this size is a glitch; ESPN adds the emergency QB and a few others


def get(url):
    """JSON from ESPN, or None if the page doesn't exist yet."""
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "nfl-predictor"}), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if attempt == 2:
                raise
        except OSError:
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)


def espn_week(week, kind):
    """Our week number -> ESPN's (season type, week). ESPN restarts at 1 in the playoffs and has the Pro Bowl as week 4."""
    if kind == "REG":
        return 2, week
    return 3, {"WC": 1, "DIV": 2, "CON": 3, "SB": 5}[kind]


def slate(season, week, kind, get=get):
    """team -> (event id, ESPN's team id, kickoff time) for one week."""
    t, w = espn_week(week, kind)
    out = {}
    for e in (get(BOARD.format(season=season, kind=t, week=w)) or {}).get("events", []):
        for c in e["competitions"][0]["competitors"]:
            code = c["team"]["abbreviation"]
            out[CODES.get(code, code)] = e["id"], c["team"]["id"], e["date"]
    return out


def roster(event, team, get=get):
    """(everyone listed, those marked as not playing), as ESPN player ids -> names."""
    d = get(ROSTER.format(event=event, team=team)) or {}
    all_ = {int(e["playerId"]): e.get("displayName", "") for e in d.get("entries", [])}
    return all_, {int(e["playerId"]): e.get("displayName", "") for e in d.get("entries", []) if e.get("didNotPlay")}


def previous(team, season, week, kind, get=get):
    """The list from the team's last game, whose players ESPN shows until the new one is posted."""
    order = [(w, "REG") for w in range(1, week if kind == "REG" else 19)]
    if kind != "REG":
        rounds = ["WC", "DIV", "CON", "SB"]
        order += [(19 + i, r) for i, r in enumerate(rounds[: rounds.index(kind)])]
    for w, k in order[::-1][:3]:   # at most a bye and an odd week in between
        game = slate(season, w, k, get).get(team)
        if game:
            return set(roster(game[0], game[1], get)[1])
    return None


def ruled_out(event, get=get):
    """ESPN player ids it lists as out or on injured reserve for this game."""
    ids = set()
    for t in (get(INJURIES.format(event=event)) or {}).get("injuries", []):
        for x in t["injuries"]:
            links = [k["href"] for k in x["athlete"].get("links", [])]
            pid = x["athlete"].get("id") or next((h.split("/id/")[1].split("/")[0] for h in links if "/id/" in h), None)
            if pid and x["status"] in ("Out", "Injured Reserve"):
                ids.add(int(pid))
    return ids


def quarterbacks(season, team, get=get):
    """ESPN player ids of a team's quarterbacks, starter first."""
    for chart in (get(DEPTH.format(season=season, team=team)) or {}).get("items", []):
        if "qb" in chart.get("positions", {}):
            order = sorted(chart["positions"]["qb"]["athletes"], key=lambda a: a["rank"])
            return [int(a["athlete"]["$ref"].split("/athletes/")[1].split("?")[0]) for a in order]
    return []


def posted(everyone, out, before):
    """Is this a new list, or last week's still showing? With no earlier game to compare to, trust it."""
    return len(out) in SIZE and (before is None or set(out) != before & set(everyone))


def path(season, week, folder=FOLDER):
    return folder / f"{season}_week{week:02d}.json"


def read(season, week, folder=FOLDER):
    f = path(season, week, folder)
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"season": season, "week": week, "teams": {}}


def check(forecast, now=None, folder=FOLDER, get=get, log=print):
    """Look for new lists in games that start soon. Returns the teams whose list is new."""
    now, new = now or datetime.now(timezone.utc), []
    season, slates = forecast["season"], {}
    for p in forecast["predictions"]:
        start = kickoff(p["date"], p["time"])
        if not now < start <= now + BEFORE:
            continue
        d = read(season, p["week"], folder)
        for team in (p["home"], p["away"]):
            key = p["week"], p["type"]
            slates.setdefault(key, None)
            if slates[key] is None:
                slates[key] = slate(season, *key, get)
            if team not in slates[key]:
                log(f"  {team}: ESPN doesn't list this game")
                continue
            event, tid, _ = slates[key][team]
            everyone, marked = roster(event, tid, get)
            before = previous(team, season, *key, get)
            hurt = ruled_out(event, get)
            out = {i: n for i, n in marked.items() if i not in (before or ()) or i in hurt}
            unsure = {i: n for i, n in marked.items() if i not in out}
            saved = d["teams"].get(team, {})
            old, final = saved.get("out"), start <= now + FINAL
            qbs = quarterbacks(season, tid, get) or saved.get("qbs", [])
            if old is not None:        # already saved: only a correction matters now
                changed = {x["espn_id"] for x in old} != set(out) or qbs != saved.get("qbs", [])
                fresh = len(marked) in SIZE and (changed or final and not saved.get("final"))
            else:
                fresh = posted(everyone, marked, before)
            log(f"  {team}: {len(out)} out, {len(unsure)} unsure, {'new list' if fresh else 'already saved' if old is not None else 'not posted yet'}")
            if fresh:
                d["teams"][team] = {"game_id": p["game_id"], "seen_at": iso(now), "final": final, "qbs": qbs,
                                    "out": [{"espn_id": i, "name": n} for i, n in sorted(out.items())],
                                    "unsure": [{"espn_id": i, "name": n} for i, n in sorted(unsure.items())]}
                folder.mkdir(parents=True, exist_ok=True)
                path(season, p["week"], folder).write_text(json.dumps(d, indent=1) + "\n", encoding="utf-8")
                new.append(team)
    return new


def scored():
    """Games that have a final score in the file the forecast reads."""
    with urllib.request.urlopen(urllib.request.Request(RESULTS, headers={"User-Agent": "nfl-predictor"}), timeout=60) as r:
        return {g["game_id"] for g in csv.DictReader(io.TextIOWrapper(r, "utf-8")) if g["home_score"] not in ("", "NA")}


def awaiting(forecast, now, seen):
    """Games that should be over but whose score the site doesn't have yet. After GIVE_UP the morning refresh has them."""
    return {p["game_id"] for p in forecast["predictions"]
            if p["game_id"] not in seen and (t := kickoff(p["date"], p["time"])) and t < now < t + GIVE_UP}


def pause(forecast, now, ahead, seen=()):
    """Seconds to wait before the next look, or None when no kickoff is within `ahead` and no score is awaited."""
    if awaiting(forecast, now, seen):
        return EVERY
    to_come = [t for t in (kickoff(p["date"], p["time"]) for p in forecast["predictions"]) if t and t > now]
    if not to_come or min(to_come) > now + ahead:
        return None
    return max(EVERY, (min(to_come) - BEFORE - now).total_seconds())


def start(workflow, **inputs):
    """Press "Run workflow" on GitHub."""
    fields = [x for k, v in inputs.items() for x in ("-F", f"inputs[{k}]={v}")]
    subprocess.run(["gh", "api", "-X", "POST", f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/workflows/{workflow}/dispatches",
                    "-f", "ref=main", *fields], check=True)


def watch(forecast, ahead, clock=lambda: datetime.now(timezone.utc), sleep=time.sleep, start=start, check=check, log=print, scored=scored):
    """Look every five minutes while games are coming up or being played. A new list or a final score starts an update."""
    until, seen = clock() + SHIFT, set()
    while (wait := pause(forecast, clock(), ahead, seen)) is not None:
        if clock() >= until:
            log("Handing over to a fresh run")
            return start("gameday.yml")
        try:
            log(clock().strftime("%H:%M UTC"))
            teams = check(forecast, clock())
            if teams:
                log("New lists: " + ", ".join(teams))
                start("site.yml", gameday="true")
            if awaiting(forecast, clock() - SHORTEST, seen):
                over = awaiting(forecast, clock(), seen) & scored()
                if over:
                    log("Final scores: " + ", ".join(sorted(over)))
                    start("site.yml", results="true")
                    seen |= over
        except Exception as e:    # ESPN or GitHub having a bad moment must not end the watch
            log(f"  Trying again in five minutes: {type(e).__name__}: {e}")
        sleep(min(wait, max((until - clock()).total_seconds(), 1)))
    log("No kickoff coming up soon")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--watch", action="store_true", help="keep looking until the day's last game is over (GitHub only)")
    latest = json.loads((ROOT / "site" / "data" / "forecast.json").read_text(encoding="utf-8"))
    if ap.parse_args().watch:
        watch(latest, timedelta(hours=float(os.environ.get("AHEAD") or 8)))
        raise SystemExit
    teams = check(latest)
    print("New lists: " + ", ".join(teams) if teams else "No new lists")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"new={'true' if teams else 'false'}\n")
