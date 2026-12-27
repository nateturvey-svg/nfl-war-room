"""Rate draft prospects on college production, against regulars at the same position."""
import re
import unicodedata
from functools import cache

import numpy as np
import pandas as pd

from . import sources

# position -> {skill: (label, how it is measured)}; keys match the NFL skills wherever the same thing can be measured
SKILLS = {
    "QB": {"passing": ("Passing value", "Expected points added per play"), "accuracy": ("Accuracy", "Completion rate over expected")},
    "RB": {"rushing": ("Rushing", "Expected points added per carry"), "power": ("Explosive runs", "Share of touches that were explosive plays"), "receiving": ("Receiving", "Receiving yards per game")},
    "WR": {"production": ("Production", "Receiving yards per game"), "efficiency": ("Efficiency", "Expected points added per target")},
    "TE": {"production": ("Production", "Receiving yards per game"), "efficiency": ("Efficiency", "Expected points added per target")},
    "OL": {},
    "IDL": {"run_stop": ("Run stopping", "Run tackles for loss and total tackles per game"), "pressure": ("Pass pressure", "Sacks and quarterback hurries per game")},
    "EDGE": {"pressure": ("Pass pressure", "Sacks and quarterback hurries per game"), "run_stop": ("Run stopping", "Run tackles for loss and total tackles per game")},
    "LB": {"run_stop": ("Run stopping", "Run tackles for loss and total tackles per game"), "coverage": ("Coverage plays", "Interceptions and pass breakups per game"),
           "pressure": ("Pass pressure", "Sacks and quarterback hurries per game")},
    "CB": {"ball": ("Ball skills", "Interceptions and pass breakups per game"), "run_stop": ("Run support", "Run tackles for loss and total tackles per game")},
    "S": {"ball": ("Ball skills", "Interceptions and pass breakups per game"), "run_stop": ("Run support", "Run tackles for loss and total tackles per game")},
}
BOARD = {"DT": "IDL", "OT": "OL", "IOL": "OL"}
POOL = {"QB": {"QB"}, "RB": {"RB"}, "WR": {"WR"}, "TE": {"TE"}, "IDL": {"DT", "NT", "DL"}, "EDGE": {"DE", "EDGE", "OLB", "DL"}, "LB": {"LB", "ILB", "OLB"},
        "CB": {"CB", "DB"}, "S": {"S", "DB"}, "OL": {"OL", "OT", "OG", "C", "G", "T"}}


@cache   # the same few thousand names come up millions of times
def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\b(jr|sr|ii|iii|iv|v)\b", "", re.sub(r"[^a-z ]", "", s)).replace(" ", "")


BIG = 30          # a "big opponent" is one of that season's 30 best teams, by results so far
BIG_TRUST = 3     # with this many big games, they count as much as the whole season


def strength():
    """Rate every team from this season's margins and opponents (blowouts capped), and look up who played whom."""
    g = sources.load("cfb_schedule")
    g = g[(g.status == "STATUS_FINAL") & g.home_score.notna() & g.away_score.notna()]
    teams = sorted(set(g.home_id) | set(g.away_id))
    ix = {t: i for i, t in enumerate(teams)}
    x = np.zeros((len(g), len(teams)))
    x[range(len(g)), g.home_id.map(ix)], x[range(len(g)), g.away_id.map(ix)] = 1, -1
    m = (g.home_score - g.away_score).clip(-28, 28) - np.where(g.neutral_site, 0, 2.5)
    rating = pd.Series(np.linalg.solve(x.T @ x + .6 * np.eye(len(teams)), x.T @ m), index=teams).sort_values(ascending=False)
    top = set(rating.index[:BIG])
    big = {(r.game_id, a) for r in g.itertuples() for a, b in ((r.home_id, r.away_id), (r.away_id, r.home_id)) if b in top}
    return big, dict(zip(g.home_id, g.home_team)), rating


def _sums(b, u, q):
    """Season totals per player for defenders, runners and receivers, and passers."""
    d = b[b.category == "defensive"].groupby("athlete_id").agg(games=("game_id", "nunique"), tackles=("totalTackles", "sum"), sacks=("sacks", "sum"), tfl=("tacklesForLoss", "sum"),
                                                               pd=("passesDefended", "sum"), hurries=("hurries", "sum"))
    d["ints"] = b[b.category == "interceptions"].groupby("athlete_id").interceptions.sum().reindex(d.index).fillna(0)
    o = u.groupby("athlete_id").agg(games=("game_id", "nunique"), targets=("targets", "sum"), rushes=("rushes", "sum"), rec=("receptions", "sum"), rec_yards=("receiving_yards", "sum"),
                                    rush_yards=("rush_yards", "sum"), touches=("touches", "sum"), explosive=("explosive_plays", "sum"), rush_epa=("rush_epa", "sum"), target_epa=("target_epa", "sum"),
                                    td=("touchdowns", "sum"))
    q = q.groupby(["passer_player_name", "school"]).agg(games=("game_id", "nunique"), att=("Att", "sum"), comp=("Comp", "sum"), n=("n", "sum"), epa=("EPA", "sum"), cpoe=("c", "sum"), yards=("Yds", "sum"),
                                                        td=("Pass_TD", "sum"), ints=("Int", "sum")).reset_index()
    return d, o, q


def _rates(t, ps):
    t = t.copy()
    g = t.games
    if ps in ("IDL", "EDGE", "LB", "CB", "S"):
        t["run"], t["tk"] = (t.tfl - t.sacks).clip(lower=0) / g, t.tackles / g
        t["pressure"], t["ball"] = (t.sacks + t.hurries) / g, (t.pd + t.ints) / g
        t["coverage"] = t.ball
    else:
        t["rushing"] = t.rush_epa / t.rushes.clip(lower=1)
        t["power"] = t.explosive / t.touches.clip(lower=1)
        t["receiving"] = t["production"] = t.rec_yards / g
        t["efficiency"] = t.target_epa / t.targets.clip(lower=1)
    return t


def _line(x, ps):
    if ps in ("RB", "WR", "TE"):
        return (f"{x.rushes:.0f} carries, {x.rush_yards:,.0f} yards; " if ps == "RB" else "") + f"{x.rec:.0f} catches, {x.rec_yards:,.0f} yards, {x.td:.0f} TD"
    return (f"{x.tackles:.0f} tackles, {x.tfl:g} for loss, {x.sacks:g} sacks, {x.hurries:.0f} hurries" if ps in ("IDL", "EDGE", "LB")
            else f"{x.tackles:.0f} tackles, {x.ints:.0f} INT, {x.pd:.0f} breakups, {x.tfl:g} for loss")


def run(board):
    ros = sources.load("cfb_roster")
    ros["key"] = (ros.first_name + " " + ros.last_name).map(norm)
    b = sources.load("cfb_player_box")
    b["athlete_id"] = b.athlete_id.astype(str)
    num = lambda c: pd.to_numeric(b[c], errors="coerce").fillna(0)
    b = b.assign(**{c: num(c) for c in ("totalTackles", "sacks", "tacklesForLoss", "passesDefended", "hurries", "interceptions", "receivingYards", "receptions", "rushingYards", "rushingAttempts")})
    u = sources.load("cfb_adv_player_usage")
    u["athlete_id"] = u.player_id.astype("Int64").astype(str) if u.player_id.dtype != object else u.player_id.astype(str)
    q = sources.load("cfb_adv_passing")
    q = q[q.Att > 0].assign(n=lambda x: x.Att + x.Sck, c=lambda x: x.CPOE * x.Att, school=lambda x: x.pos_team)
    big, _, _ = strength()
    hard = lambda f, team: f[[k in big for k in zip(f.game_id, f[team])]]
    d, o, qb = _sums(b, u, q)
    d_big, o_big, qb_big = _sums(hard(b, "team_id"), hard(u, "pos_team_id"), hard(q, "pos_team_id"))
    q = qb
    q["key"], qb_big["key"] = q.passer_player_name.map(norm), qb_big.passer_player_name.map(norm)
    ros["athlete_id"] = ros.athlete_id.astype(str)

    z = lambda s, ref: (s - ref.mean()) / ref.std()
    pct = lambda s, ref: s.map(lambda x: 100 * ((ref < x).mean() + .5 * (ref == x).mean()))
    rate, season = {}, {}
    where = ros.set_index("athlete_id").position
    for ps in SKILLS:
        ids = set(where[where.isin(POOL[ps])].index)
        if ps == "QB" or not SKILLS[ps]:
            continue
        full, part = (d, d_big) if ps in ("IDL", "EDGE", "LB", "CB", "S") else (o, o_big)
        t, h = _rates(full[full.games >= 4], ps), _rates(part, ps)
        if full is d:
            ref = t[t.index.isin(ids) & (t.games >= 7) & (t.tk >= (1.2 if ps in ("IDL", "EDGE", "CB") else 2.5))].index
            for x in (h, t):
                x["run_stop"] = z(x.run, t.run[ref]) + z(x.tk, t.tk[ref])
        else:
            ref = t[t.index.isin(ids) & ((t.rushes >= 70) if ps == "RB" else (t.targets >= (30 if ps == "WR" else 15)))].index
        w = (h.games / (h.games + BIG_TRUST)).reindex(t.index).fillna(0)
        peers = h.index.isin(ref) & (h.games >= 2)     # big games are compared with other regulars' big games, so a hard schedule is no penalty
        season[ps] = {sk: pct(t[sk], t[sk][ref]) for sk in SKILLS[ps]}
        rate[ps] = {sk: (1 - w) * season[ps][sk] + w * pct(h[sk], h[sk][peers]).reindex(t.index).fillna(0) for sk in SKILLS[ps]}
    qr = q[q.att >= 150]
    out, missing = [], []
    for r in board.itertuples():
        ps = BOARD.get(r.position, r.position)
        m = ros[(ros.key == norm(r.name)) & (ros.team.map(norm) == norm(r.school))]
        if m.empty:  # nicknames: same school and surname, one plausible position
            last = norm(r.name.replace("Jr.", "").replace("Sr.", "").split()[-1] if r.name.split()[-1] not in ("II", "III", "IV") else r.name.split()[-2])
            m = ros[(ros.last_name.map(norm) == last) & (ros.team.map(norm) == norm(r.school)) & ros.position.isin(POOL[ps])]
            m = m if len(m) == 1 else m.iloc[0:0]
        rec = {"rank": r.rank, "name": r.name, "school": r.school, "pos": ps, "spot": {"OT": "Tackle", "IOL": "Interior"}.get(r.position, ""), "boards": r.boards, "avg": r.average_rank, "declared": bool(r.declared), "skills": {}, "line": ""}
        if m.empty:
            missing.append(r.name)
            out.append(rec)
            continue
        p = m.iloc[0]
        rec["ht"], rec["wt"] = (int(p.height) if p.height == p.height else None), (int(p.weight) if p.weight == p.weight else None)
        i = p.athlete_id
        if ps == "QB":
            mine = lambda f: f[(f.key == norm(r.name)) & f.school.map(lambda s: norm(s).startswith(norm(r.school)))]
            x, h = mine(q), mine(qb_big)
            if len(x):
                x = x.iloc[0]
                score = lambda v, r: {"passing": pct(pd.Series([v.epa / v.n]), r.epa / r.n)[0], "accuracy": pct(pd.Series([v.cpoe / v.att]), r.cpoe / r.att)[0]}
                say = lambda v: f"{v.comp:.0f} of {v.att:.0f}, {v.yards:,.0f} yards, {v.td:.0f} TD, {v.ints:.0f} INT"
                rec["skills"], rec["line"] = score(x, qr), say(x)
                if len(h):
                    h = h.iloc[0]
                    w, s2 = h.games / (h.games + BIG_TRUST), score(h, qb_big[qb_big.att >= 50])
                    rec["big"] = {"games": int(h.games), "line": say(h), "change": round(float(np.mean([s2[k] - rec["skills"][k] for k in s2])))}
                    rec["skills"] = {k: (1 - w) * v + w * s2[k] for k, v in rec["skills"].items()}
        elif ps in rate:
            rec["skills"] = {sk: float(s[i]) for sk, s in rate[ps].items() if i in s.index}
            full, part = (o, o_big) if ps in ("RB", "WR", "TE") else (d, d_big)
            if i in full.index:
                rec["line"] = _line(full.loc[i], ps)
                if i in part.index and rec["skills"]:
                    n = int(part.games[i])
                    w = n / (n + BIG_TRUST)
                    rec["big"] = {"games": n, "line": _line(part.loc[i], ps), "change": round(float(np.mean([(v - season[ps][sk][i]) / w for sk, v in rec["skills"].items()])))}
        out.append(rec)
    return out, missing
