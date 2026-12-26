"""Next year's cap room, the contracts that decide it, and the dates that matter."""
import json

import pandas as pd

from engine import data as base

from . import sources
from .gm import CODE

BOARDS = base.CACHE.parent / "boards"


def run(season, names, team, pay, end, pos, players):
    """names, team, pay (this year's estimate, $M), end, pos: player id -> value."""
    year = season + 1
    f = json.loads((BOARDS / f"cap_{year}.json").read_text(encoding="utf-8"))
    h = sources.load("cap_hits")
    h["t"] = h.team.map(CODE)
    now, nxt, after = (h[h.year == y].set_index("gsis_id") for y in (season, year, year + 1))
    active = nxt.groupby("t").cap.sum()
    f.setdefault("active", {})
    fresh = not f["active"]
    out = {}
    first = players[(players.rookie_season == year - 3) & players.draft_pick.between(1, 32)]
    for t, room in f["space"].items():
        if fresh:
            f["active"][t] = round(float(active[t]), 3)
        # Published room, moved by every contract signed, cut or changed since it was published.
        space = f["cap"] - f["space_cap"] + room - (active[t] - f["active"][t])
        mine = nxt[nxt.t == t].sort_values("cap", ascending=False)
        row = lambda i, r: {"id": i, "name": names.get(i, r.player), "pos": pos.get(i, ""), "cap": round(r.cap, 1), "save": round(r.cap - r.dead, 1), "dead": round(r.dead, 1), "end": int(end.get(i, 0)) or None}
        big = [{k: v for k, v in row(i, r).items() if k not in ("save", "dead")} for i, r in mine.head(8).iterrows() if r.cash > 0]
        void = [row(i, r) | {"dead": round(max(r.dead, r.cap), 1)} for i, r in mine.iterrows() if r.cash == 0 and r.cap >= 3]
        cuts = [row(i, r) | {"worth": round(pay.get(i, 0), 1)} for i, r in mine.iterrows() if r.cash > 0 and r.cap - r.dead >= 4 and r.cap > 1.15 * pay.get(i, 0) and end.get(i, 0) >= year]
        cuts = sorted(cuts, key=lambda x: x["worth"] - x["cap"])[:5]
        two = after[(after.t == t)]
        last = [i for i, e in end.items() if e == year and team.get(i) == t and pay.get(i, 0) >= 8]
        last = sorted(({"id": i, "name": names.get(i, ""), "pos": pos.get(i, ""), "worth": round(pay[i], 1), "cap": round(float(nxt.cap.get(i, 0)), 1)} for i in last), key=lambda x: -x["worth"])[:8]
        opt = []
        for i, p in first.set_index("gsis_id").iterrows():
            if team.get(i) == t and end.get(i, 0) == year:
                o = (f["option"].get(pos.get(i)) or [None])[0]
                opt.append({"id": i, "name": names.get(i, ""), "pos": pos.get(i, ""), "option": o, "worth": round(pay.get(i, 0), 1)})
        out[t] = {"space": round(float(space), 1), "signed": int((nxt.t == t).sum()), "committed_after": round(float(two.cap.sum()), 1), "big": big, "void": void, "cuts": cuts, "last_year": last, "options": opt}
    if fresh:
        (BOARDS / f"cap_{year}.json").write_text(json.dumps(f, ensure_ascii=False, indent=1), encoding="utf-8")
    return {k: f[k] for k in ("cap", "cap_low", "cap_high", "cap_after", "cap_note", "space_date", "tags", "rfa", "dates")} | {"teams": out}
