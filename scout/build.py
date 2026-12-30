"""Put team needs, free agents and prospects together. build_site.py runs this and publishes the result."""
import json
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from engine import data as base
from engine.season import order_today

from . import boards, cap as caps, college, form, gm, history, market, nfl, sources, plan
from .value import POSITIONS

ROOT = Path(__file__).resolve().parent.parent
HALF = 9   # games each team must have played before the draft order follows the standings
r1 = lambda x, n=1: None if x is None or x != x else round(float(x), n)


def order_basis(season, games):
    """Where the draft order comes from: the league itself, today's standings, or the forecast early in a season."""
    if (ROOT / "data" / "boards" / f"draft_order_{season + 1}.json").exists():
        return "league"
    g = games[(games.season == season) & (games.game_type == "REG") & games.home_score.notna()]
    played = pd.concat([g.home_team, g.away_team]).value_counts()
    return "today" if len(played) == 32 and played.min() >= HALF else "forecast"


def draft_order(season, forecast, games):
    """Every pick of the next draft, before compensatory picks, so later pick numbers run a little low.

    The league's own order once it is set. Until then, the order if the season ended today, or, before every team
    has played half its games, the forecast's: weakest first, then playoff teams by how far they are likely to go.
    """
    real = ROOT / "data" / "boards" / f"draft_order_{season + 1}.json"
    if real.exists():  # once the league sets the order, use it, compensatory picks included
        return json.loads(real.read_text(encoding="utf-8"))
    T = forecast["teams"]
    if order_basis(season, games) == "today":
        groups = order_today(games[games.season == season], np.random.default_rng(season))
    else:
        field = sorted(T, key=lambda t: -T[t]["playoffs"])[:14]
        out = sorted((t for t in T if t not in field), key=lambda t: T[t]["wins"])
        groups = [[t] for t in out + sorted(field, key=lambda t: T[t]["conf_game"] + T[t]["super_bowl"] + T[t]["champion"])]
    # Teams with equal records take turns: whoever picks first among them in one round picks last in the next.
    rounds = {r: [t for g in groups for t in g[(r - 1) % len(g):] + g[:(r - 1) % len(g)]] for r in range(1, 8)}
    owner, note = {}, {}
    f = ROOT / "data" / "boards" / f"traded_picks_{season + 1}.csv"
    if f.exists():
        moves = pd.read_csv(f).fillna("")
        for m in moves.itertuples():
            owner[int(m.round), m.original] = m.owner
            note[int(m.round), m.original] = ". ".join(x for x in (m.note, getattr(m, "condition", "")) if x)
        split = moves[moves.owner.str.contains("_OR_")]
        for (rnd, who), g in split.groupby(["round", "owner"]):  # one team keeps the worse pick, the other takes the better one
            keep, take = who.split("_OR_")
            for i, t in enumerate(sorted(g.original, key=rounds[int(rnd)].index)):
                owner[int(rnd), t] = keep if i else take
    return [{"round": r, "pick": 32 * (r - 1) + i + 1, "from": t, "owner": owner.get((r, t), t), "note": note.get((r, t), "")}
            for r in rounds for i, t in enumerate(rounds[r])]


def win_rates(season, team, names):
    """ESPN win rates for the players it lists. Free, measured with tracking data, but leaders only."""
    f = ROOT / "data" / "boards" / f"win_rates_{season}.json"
    if not f.exists():
        return {}, {}, None
    d = json.loads(f.read_text(encoding="utf-8"))
    who = {}
    for i, t in team.items():
        who.setdefault((college.norm(names.get(i, "")), t), i)
        who.setdefault(college.norm(names.get(i, "")), i)
    out, units, lost = {}, {}, []
    for k in ("pass_block", "run_block", "pass_rush", "run_stop"):
        for x in d[k].split(";"):
            *n, t, v = x.split()
            i = who.get((college.norm(" ".join(n)), t)) or who.get(college.norm(" ".join(n)))
            if i:
                out.setdefault(i, {})[k] = int(v)
            else:
                lost.append(" ".join(n))
    for k in ("pass_block", "run_block"):
        units[k] = {t: int(v) for t, v in (x.split() for x in d[f"team_{k}"].split(";"))}
    return out, units, {"source": d["source"], "through": d["through"], "note": d["note"], "missing": lost}


def run(season=None, log=print):
    season = season or base.board_season()
    tables = base.load()
    log("Grading position groups and players")
    N = nfl.run(season, tables)
    pl, info, con = N["players"], N["info"], N["contracts"]
    ros = tables["roster"]
    ros = ros[ros.season == season].sort_values("week").drop_duplicates("gsis_id", keep="last")
    team, status = dict(zip(ros.gsis_id, ros.team)), dict(zip(ros.gsis_id, ros.status))
    slate = tables["games"][tables["games"].season == season]
    old_team = team
    if slate[slate.game_type == "SB"].home_score.notna().any():  # weekly rosters stop after the season, so follow offseason moves
        moved = sources.load("players").dropna(subset=["latest_team"])
        moved = dict(zip(moved.gsis_id, moved.latest_team.replace(base.FRANCHISE)))
        team = {i: moved.get(i, t) for i, t in team.items()}
    else:
        team = {i: t for i, t in team.items() if status[i] not in ("CUT", "RET")}   # released players aren't on the team any more
    act = con[con.is_active & (con.end > 0)].groupby("gsis_id")
    end = act.end.max().to_dict()
    cap = con[(con.year_signed == season) & (con.apy > 5)]
    cap = float((cap.apy / cap.apy_cap_pct).median())  # this year's salary cap, in $ millions
    born, rookie, names = pd.to_datetime(info.birth_date, errors="coerce"), info.rookie_season, info.display_name
    start = pd.Timestamp(season + 1, 9, 1)

    log("Pricing players, reading general managers and the cap")
    rows = history.season_rows(season, pl, tables, info)
    panel = market.panel(rows, season)
    prices = market.fit_predict(panel, season, N["positions"])
    real = prices.real
    impact = nfl.project(panel, season)
    habits = gm.run(season, panel)
    stay = plan.expiring(panel, season)
    recent = form.players(season, tables, N["positions"], N["week"])
    qbs = form.quarterbacks(season, tables, sources.load("players"), con, now=team)
    rates, line_rates, rate_info = win_rates(season, team, names)
    next_cap = json.loads((ROOT / "data" / "boards" / f"cap_{season + 1}.json").read_text(encoding="utf-8"))["cap"]

    def tag_role(i):
        x = recent.get(i)
        if not x:
            return None
        return "new" if x["now"] >= .6 and x["before"] <= .35 else "lost" if x["before"] >= .6 and x["now"] <= .2 else None

    def run_of_form(i, pos):
        """Average percentile change over the last five weeks, on the skills that hold up best."""
        x = recent.get(i, {}).get("skills")
        if not x:
            return None
        w = {k: nfl.CARRY[pos].get(k, .2) for k in x}
        return round(sum(w[k] * (v[1] - v[0]) for k, v in x.items()) / sum(w.values()))

    def card(i, r):
        sk = {"discipline": nfl.DISCIPLINE} if r.pos == "OL" else nfl.SKILLS[r.pos]
        return {"id": i, "name": names.get(i, i), "pos": r.pos, "spot": N["line_spots"].get(i, "") if r.pos == "OL" else "", "team": team.get(i), "age": r1((start - born[i]).days / 365.25) if born.get(i) == born.get(i) else None,
                "share": r1(r.share, 2), "pay": r1(r.pay / 100 * cap), "real": r1(real[i] / 100 * next_cap) if i in real.index else None, "pay_pct": r1(r.pay_pct, 0), "impact": r1(impact.get(i), 0), "role": tag_role(i), "run": run_of_form(i, r.pos), "rates": rates.get(i), "stay": r1(stay.get(i), 2) if end.get(i) == season else None, "end": int(end[i]) if i in end else None, "ir": status.get(i) == "RES",
                "skills": {k: r1(r[k], 0) for k in sk if k in r and r[k] == r[k]}, "raw": {k: r1(r[k + "_raw"], 2) for k in sk if k + "_raw" in r and r[k + "_raw"] == r[k + "_raw"]}}

    c = N["counts"]
    snaps = c.assign(new=c.id.map(team), snaps=c.off_share + c.def_share)
    snaps = snaps[snaps.new != snaps.id.map(old_team)].groupby(["new", "pos", "id"]).snaps.sum()
    moves = {k: g.droplevel([0, 1]) for k, g in snaps.groupby(level=[0, 1])}
    teams = {}
    for t in sorted(ros.team.unique()):
        u = {}
        for ps in POSITIONS:
            x = N["units"][ps]
            d = c[(c.team == t) & (c.pos == ps)]
            snaps = d.set_index("id")[["off_share", "def_share"]].sum(axis=1).sort_values(ascending=False)
            here = snaps[[team.get(i) == t for i in snaps.index]]
            new = moves.get((t, ps), snaps.iloc[:0])  # signed or traded for since the season ended
            leaving = sum(v for i, v in here.items() if end.get(i, 0) <= season and end.get(i))
            gone = snaps.sum() - here.sum()
            u[ps] = {"rank": int(x["rank"][t]), "z": r1(x["overall"][t], 2), "expiring": r1(max(0, leaving + gone - new.sum()) / max(snaps.sum(), 1e-9), 2),
                     "skills": {k: {"value": r1(x["values"].loc[t, k], 2), "z": r1(x["z"].loc[t, k], 2), "rank": int(x["skill_rank"].loc[t, k])} for k in nfl.SKILLS[ps]},
                     "players": [card(i, pl.loc[i]) for i, v in pd.concat([here, new]).sort_values(ascending=False).head(6).items() if i in pl.index and v >= .08 * N["week"]]}
        teams[t] = u
    log("Listing free agents")
    fa = []
    for i, r in pl.iterrows():
        if end.get(i) != season or i not in team or status.get(i) in ("RET",) or r.pay != r.pay:
            continue
        y = rookie.get(i, np.nan)
        kind = "Unrestricted" if y <= season - 3 else "Restricted" if y == season - 2 else None
        if kind and (r.share >= .15 or r.pay_pct >= 60 and (r.share > 0 or status.get(i) == "RES")):
            fa.append({**card(i, r), "type": kind})
    fa.sort(key=lambda p: -(p["pay"] or 0))
    movers = [{**card(i, r), "before": r1(recent[i]["before"], 2), "now": r1(recent[i]["now"], 2)} for i, r in pl.iterrows()
              if i in recent and i in team and (tag_role(i) or r.pos != "QB" and r.share >= .3 and abs(run_of_form(i, r.pos) or 0) >= 25)]
    log("Rating draft prospects")
    board, board_sources = boards.load(season + 1)
    prospects, missing = college.run(board) if board is not None else ([], [])
    if missing:
        log(f"  No college stats found for: {', '.join(missing)}")
    forecast = json.loads((ROOT / "site" / "data" / "forecast.json").read_text(encoding="utf-8"))
    order = draft_order(season, forecast, tables["games"])
    worth = {i: real[i] / 100 * next_cap for i in pl.index if i in real.index}   # one value per player everywhere on the site
    room = caps.run(season, names, team, worth, end, N["positions"], sources.load("players"))
    log("Weighing each team's options")
    h = sources.load("cap_hits")
    hits = {r.gsis_id: (r.cap, r.bonus_left) for r in h[h.year == season + 1].itertuples()}
    ages = {i: (start - born[i]).days / 365.25 for i in pl.index if born.get(i) == born.get(i)}
    likely = {t: sorted(x["qbs"], key=lambda q: -q["chance"]) for t, x in qbs.items()}
    plans = plan.run(season, pl, team, end, names, worth, ages, impact, order, hits, {t: x["space"] for t, x in room["teams"].items()}, likely, {t: x["playoffs"] for t, x in forecast["teams"].items()}, tables, next_cap, panel)
    out = {"season": season, "week": N["week"], "updated": date.today().isoformat(), "cap": r1(cap), "pay_check": N["pay_check"], "positions": POSITIONS,
           "skills": {p: {k: {"label": a, "how": b} for k, (a, b) in s.items()} for p, s in nfl.SKILLS.items()},
           "carry": nfl.CARRY, "line_skills": {"discipline": dict(zip(("label", "how"), nfl.DISCIPLINE))}, "college_skills": {p: {k: {"label": a, "how": b} for k, (a, b) in s.items()} for p, s in college.SKILLS.items()},
           "average": {p: {k: r1(v, 2) for k, v in x["average"].items()} for p, x in N["units"].items()},
           "teams": teams, "free_agents": fa, "prospects": [{**p, "skills": {k: r1(v, 0) for k, v in p["skills"].items()}} for p in prospects], "order": order, "order_basis": order_basis(season, tables["games"]),
           "board_sources": board_sources, "board_status": boards.status(), "league_status": boards.status("league_status.json"), "gms": habits, "qbs": qbs, "line_rates": line_rates, "rate_info": rate_info, "movers": movers,
           "room": room, "plans": plans}
    record = ROOT / "data" / "boards" / "track_record.json"
    out["record"] = json.loads(record.read_text(encoding="utf-8")) if record.exists() else None
    return out
