"""Grade the game-day lists afterward: python -m engine.list_check

The league's official inactive lists reach nflverse a day or so after a game.
This compares each saved list, and the quarterback each forecast expected, with
what really happened, and saves the result in data/inactives/checked.json. A
mistake also shows as a warning on the GitHub run, so a change at ESPN is noticed.
"""
import json

from . import data, inactives, locks

FILE = inactives.FOLDER / "checked.json"


def grade(saved, games, roster, games_saved, ids):
    """One row per team whose official list is known. `ids` turns ESPN player ids into ours."""
    rows = []
    week = roster[(roster.season == saved["season"]) & (roster.week == saved["week"])]
    played = games[games.home_score.notna()].set_index("game_id")
    for team, x in saved["teams"].items():
        mine = week[week.team == team]
        official = mine[mine.status == "INA"]
        if official.empty or x["game_id"] not in played.index:
            continue
        g, side = played.loc[x["game_id"]], "home" if x["game_id"].endswith("_" + team) else "away"
        out = {ids.get(p["espn_id"]): p["name"] for p in x["out"]}
        active = set(mine[mine.status == "ACT"].gsis_id)
        expected, started = games_saved.get(x["game_id"], {}).get(f"{side}_qb"), g[f"{side}_qb_name"]
        rows.append({"game_id": x["game_id"], "team": team, "official": len(official),
                     "caught": int(official.gsis_id.isin(out).sum()),
                     "missed": sorted(official[~official.gsis_id.isin(out)].full_name),
                     "wrongly_out": sorted(n for i, n in out.items() if i in active),
                     "expected_qb": expected, "started_qb": started, "qb_right": expected == started})
    return rows


def run(log=print):
    t = data.load()
    rows = []
    for f in sorted(inactives.FOLDER.glob("*_week*.json")):
        saved = json.loads(f.read_text(encoding="utf-8"))
        locked = json.loads((locks.FOLDER / f.name).read_text(encoding="utf-8"))["games"] if (locks.FOLDER / f.name).exists() else []
        rows += grade(saved, t["games"], t["roster"], {g["game_id"]: g for g in locked}, t["ids"])
    old = json.loads(FILE.read_text(encoding="utf-8")) if FILE.exists() else []
    seen = {(r["game_id"], r["team"]) for r in rows}
    kept = [r for r in old if (r["game_id"], r["team"]) not in seen]    # past seasons' rosters are no longer loaded
    before = {(r["game_id"], r["team"]) for r in old}
    for r in rows:
        if (r["game_id"], r["team"]) not in before and (r["wrongly_out"] or not r["qb_right"]):
            log(f"::warning::{r['game_id']} {r['team']}: wrongly out {r['wrongly_out'] or 'nobody'}; "
                f"expected {r['expected_qb']} at quarterback, {r['started_qb']} started")
    if rows:
        FILE.write_text(json.dumps(kept + rows, indent=1) + "\n", encoding="utf-8")
    log(f"Game-day lists checked against the official ones: {len(rows)} teams")


if __name__ == "__main__":
    run()
