"""Data for the site's extra pages: the scorecard, playoff what-ifs, weekly changes and Be the GM.

    python -m scout.extras                  write site/data/extras.json and this week's snapshot
    python -m scout.extras --rebuild 15     work out what an earlier week's snapshot would have said

build_site.py runs this last. Betting lines are read here, straight into the scorecard, only to show how the
favorite did in games already played. They are never cached and nothing the models read contains them.
"""
import argparse
import json
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from engine import data as base

from . import coaches, narratives, sources
from .gm import CODE

ROOT = Path(__file__).resolve().parent.parent
SNAPS = ROOT / "data" / "snapshots"
LOCKED = ROOT / "data" / "predictions"
SITE = ROOT / "site" / "data"
OUT = SITE / "extras.json"

_read = lambda f: json.loads(Path(f).read_text(encoding="utf-8"))
_num = lambda x: None if x is None or x != x else float(x)


# ---- schedule and scorecard ----

def schedule(g, season):
    """Every game this season: results where there are any, for replaying the standings."""
    g = g[g.season == season].sort_values(["gameday", "gametime", "game_id"])
    return [{"id": r.game_id, "week": int(r.week), "type": r.game_type, "date": r.gameday, "home": r.home_team, "away": r.away_team,
             "hs": None if r.home_score != r.home_score else int(r.home_score), "as": None if r.away_score != r.away_score else int(r.away_score)}
            for r in g.itertuples()]


def lines(season, old):
    """{game_id: points the home team was favored by}, or last time's copy if the download fails."""
    try:
        g = base._csv("schedules/games.csv")
        g = g[(g.season == season) & g.home_score.notna() & g.spread_line.notna()]
        return {r.game_id: float(r.spread_line) for r in g.itertuples()}
    except Exception:
        return {x["id"]: x["line"] for x in (old or {}).get("scorecard", []) if x.get("line") is not None}


def locked(season):
    """Predictions saved before kickoff: ({game_id: game}, {ids of games that kicked off unsaved})."""
    games, missed = {}, set()
    for f in sorted(LOCKED.glob(f"{season}_week*.json")):
        d = _read(f)
        games |= {x["game_id"]: x for x in d["games"]}
        missed |= {x["game_id"] for x in d.get("missed", [])}
    return games, missed


def scorecard(games, results, saved, line):
    """One row per finished game. saved=True only if the prediction was stored before kickoff."""
    after = {(r["week"], r["home"], r["away"]): r["home_prob"] for r in results}
    rows = []
    for g in games:
        if g["hs"] is None:
            continue
        s = saved.get(g["id"])
        p = s["home_prob"] if s else after.get((g["week"], g["home"], g["away"]))
        if p is not None:
            rows.append({"id": g["id"], "week": g["week"], "home": g["home"], "away": g["away"], "prob": round(p, 4), "margin": g["hs"] - g["as"], "line": line.get(g["id"]), "saved": bool(s)})
    return rows


# ---- weekly snapshots ----

def key(forecast, today):
    """A name for the current week. Once the season is over, calendar weeks take the place of game weeks."""
    if forecast["predictions"]:
        return f"{forecast['season']}_week{forecast['week']:02d}"
    y, w, _ = today.isocalendar()
    return f"{forecast['season']}_off{y}{w:02d}"


def firsts(order):
    out = {}
    for o in order:
        if o["round"] == 1:
            out.setdefault(o["owner"], []).append(o["pick"])
    return out


def snapshot(forecast, scouting, today):
    first = firsts(scouting["order"]) if scouting else {}
    s = {"key": key(forecast, today), "season": forecast["season"], "week": forecast["week"], "date": today.isoformat(), "rebuilt": False,
         "teams": {t: {**{k: round(x[k], 4) for k in ("playoffs", "division", "seed1", "champion", "wins")}, "record": x["record"], "picks": first.get(t, [])}
                   for t, x in forecast["teams"].items()}}
    if scouting:
        s["free_agents"] = {p["id"]: [p["real"], p["stay"], bool(p["ir"])] for p in scouting["free_agents"]}
        s["prospects"] = {p["name"]: [p["rank"], bool(p["declared"])] for p in scouting["prospects"]}
    return s


def changes(now, folder=SNAPS):
    """The newest snapshot from an earlier week, to compare with today's numbers."""
    old = [_read(f) for f in folder.glob("*.json")]
    old = [s for s in old if s["key"] != now["key"] and s["date"] < now["date"]]
    return max(old, key=lambda s: s["date"]) if old else None


# ---- contracts, for Be the GM ----

def contracts(season, hits):
    """Next year's deals by team: cap hit, what stays on the cap if he's cut, and if he's traded."""
    d = hits[(hits.year == season + 1) & (hits.cash > 0)].copy()
    d["t"] = d.team.map(CODE)
    out = {}
    for r in d.sort_values("cap", ascending=False).itertuples():
        if r.t == r.t:
            out.setdefault(r.t, []).append([r.gsis_id, r.player, r.position, round(r.cap, 1), round(r.dead, 1), round(r.bonus_left, 1)])
    return out


def rookie_cap(season, hits, draft, now_cap, next_cap):
    """First-year cap hit by pick, from this year's rookies, moved to next year's cap."""
    x = hits[hits.year == season].merge(draft[draft.season == season], on="gsis_id")
    x = x[x.cap > 0].sort_values("pick").drop_duplicates("pick")
    v = np.interp(range(1, 261), x.pick, np.minimum.accumulate(x.cap)) * next_cap / now_cap
    return [round(float(a), 2) for a in v]


def either(season):
    """Swapped picks that depend on the final order: `take` gets the better of the teams' picks, `keep` the other."""
    f = ROOT / "data" / "boards" / f"traded_picks_{season + 1}.csv"
    if not f.exists():
        return []
    m = pd.read_csv(f).fillna("")
    m = m[m.owner.str.contains("_OR_")]
    return [{"round": int(r), "keep": o.split("_OR_")[0], "take": o.split("_OR_")[1], "teams": sorted(g.original)} for (r, o), g in m.groupby(["round", "owner"])]


# ---- put it together ----

def coaching(old, log=print):
    """The head coach and general manager market. A problem here keeps the last copy and never stops the other pages."""
    try:
        return coaches.run()
    except Exception as e:
        log(f"Coach market kept its last copy: {e}")
        return (old or {}).get("coaching")


def talk(old, today, log=print):
    """What the media is saying about each team. Like the coach market, a problem here keeps the last copy."""
    try:
        return narratives.run(today)
    except Exception as e:
        log(f"Media narratives kept their last copy: {e}")
        return (old or {}).get("narratives")


def run(today=None, log=print):
    today = today or date.today()
    f, s = _read(SITE / "forecast.json"), _read(SITE / "scouting.json")
    season = f["season"]
    old = _read(OUT) if OUT.exists() else None
    games = schedule(pd.read_parquet(base.CACHE / "games.parquet"), season)
    saved, missed = locked(season)
    now = snapshot(f, s, today)
    SNAPS.mkdir(parents=True, exist_ok=True)
    here = SNAPS / f"{now['key']}.json"
    if not here.exists():       # the first look each week is the one to compare with later
        here.write_text(json.dumps(now, separators=(",", ":")), encoding="utf-8")
    hits = sources.load("cap_hits")
    out = {"season": season, "week": f["week"], "updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "today": today.isoformat(),
           "games": games, "scorecard": scorecard(games, f["results"], saved, lines(season, old)), "missed": sorted(missed), "first_saved": min((x["kickoff"] for x in saved.values()), default=None),
           "before": changes(now), "either": either(season), "contracts": contracts(season, hits),
           "rookie_cap": rookie_cap(season, hits, sources.load("draft"), s["cap"], s["room"]["cap"]),
           "coaching": coaching(old, log), "narratives": talk(old, today, log)}
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    log(f"Extra pages: {len(out['scorecard'])} finished games, {sum(r['saved'] for r in out['scorecard'])} saved before kickoff")
    return out


def rewind(tables, season, week):
    """The same tables as they stood before `week` of `season` was played."""
    t = dict(tables)
    g = t["games"].copy()
    later = (g.season == season) & (g.week >= week)
    g.loc[later, ["home_score", "away_score"]] = np.nan
    t["games"] = g[~(later & (g.game_type != "REG"))]
    for k in ("team", "qb", "snaps"):
        t[k] = t[k][~((t[k].season == season) & (t[k].week >= week))]
    for k in ("roster", "injuries"):    # published before the games, so that week's own copy is fair to use
        t[k] = t[k][~((t[k].season == season) & (t[k].week > week))]
    return t


def rebuild(week, today=None):
    """Forecast an earlier week again, using only results from before it, and save it marked as rebuilt."""
    from engine import forecast

    from .build import draft_order
    season, tables = base.current_season(), base.load()
    was = base.load
    t = rewind(tables, season, week)
    try:
        base.load = lambda: t
        f = forecast.run(download=False)
    finally:
        base.load = was
    days = t["games"][(t["games"].season == season) & (t["games"].week == week)].gameday
    s = snapshot(f, None, date.fromisoformat(min(days))) | {"rebuilt": True}
    first = firsts(draft_order(season, f, t["games"]))
    for k, x in s["teams"].items():
        x["picks"] = first.get(k, [])
    SNAPS.mkdir(parents=True, exist_ok=True)
    (SNAPS / f"{s['key']}.json").write_text(json.dumps(s, separators=(",", ":")), encoding="utf-8")
    return s


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--rebuild", type=int, metavar="WEEK")
    a = ap.parse_args()
    if a.rebuild:
        rebuild(a.rebuild)
    run()
