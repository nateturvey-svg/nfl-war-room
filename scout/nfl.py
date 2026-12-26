"""Grade every position group and player on the same skills, against league average."""
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge

from engine import data as base

from . import sources
from .value import OFFENSIVE_LINE, POSITIONS, estimate, positions

# position -> {skill: (label, how it is measured)}
SKILLS = {
    "QB": {"passing": ("Passing value", "Expected points added per dropback"), "accuracy": ("Accuracy", "Completion rate over expected")},
    "RB": {"rushing": ("Rushing", "Rushing yards over expected per carry"), "power": ("After contact", "Yards after contact per carry"),
           "receiving": ("Receiving", "Receiving yards per passing play on the field")},
    "WR": {"production": ("Production", "Receiving yards per passing play on the field"), "efficiency": ("Efficiency", "Expected points added per target"),
           "separation": ("Separation", "Average yards of separation when targeted")},
    "TE": {"production": ("Production", "Receiving yards per passing play on the field"), "efficiency": ("Efficiency", "Expected points added per target")},
    "OL": {"pass_block": ("Pass protection", "Share of dropbacks with no pressure allowed"), "run_block": ("Run blocking", "Rushing yards before contact per carry")},
    "IDL": {"run_stop": ("Run stopping", "Run plays stopped short of success, per run snap"), "pressure": ("Pass pressure", "Pressures per pass snap")},
    "EDGE": {"pressure": ("Pass pressure", "Pressures per pass snap"), "run_stop": ("Run stopping", "Run plays stopped short of success, per run snap")},
    "LB": {"run_stop": ("Run stopping", "Run plays stopped short of success, per run snap"), "coverage": ("Coverage", "Yards allowed per pass snap (fewer is better)"),
           "tackling": ("Sure tackling", "Share of tackle tries not missed")},
    "CB": {"coverage": ("Coverage", "Yards allowed per pass snap (fewer is better)"), "ball": ("Ball skills", "Interceptions and pass breakups per pass snap"),
           "tackling": ("Sure tackling", "Share of tackle tries not missed")},
    "S": {"coverage": ("Coverage", "Yards allowed per pass snap (fewer is better)"), "ball": ("Ball skills", "Interceptions and pass breakups per pass snap"),
          "run_stop": ("Run support", "Run plays stopped short of success, per run snap"), "tackling": ("Sure tackling", "Share of tackle tries not missed")},
}
WEIGHT = {"QB": (.75, .25), "RB": (.45, .3, .25), "WR": (.5, .3, .2), "TE": (.6, .4), "OL": (.6, .4), "IDL": (.5, .5), "EDGE": (.7, .3),
          "LB": (.45, .35, .2), "CB": (.6, .25, .15), "S": (.4, .2, .2, .2)}
SCALE = {"run_stop": 100, "pressure": 100, "ball": 100, "tackling": 100, "pass_block": 100, "passing": 1, "accuracy": 1}
# skill -> (total column, opportunity column, opportunities needed before a player's rate is trusted halfway)
RATES = {"passing": ("qb_epa", "dropbacks", 150), "accuracy": ("cpoe", "throws", 150), "rushing": ("ryoe", "ngs_carries", 60), "power": ("yac", "carries", 50),
         "receiving": ("rec_yards", "routes", 100), "production": ("rec_yards", "routes", 120), "efficiency": ("rec_epa", "targets", 35),
         "separation": ("sep", "sep_n", 25), "run_stop": ("stops", "run_snaps", 90), "pressure": ("pressures", "pass_snaps", 110),
         "coverage": ("yards_allowed", "pass_snaps", 160), "ball": ("ball", "pass_snaps", 300), "tackling": ("made", "tries", 30)}
LOW_IS_GOOD = {"coverage"}
# How well a player's percentile carries into the next season (correlation, 2018-2026; see backtests/). Fit scores trust a skill accordingly.
CARRY = {"QB": {"passing": .44, "accuracy": .30}, "RB": {"rushing": .16, "power": .20, "receiving": .52}, "WR": {"production": .58, "efficiency": .20, "separation": .58},
         "TE": {"production": .70, "efficiency": .22}, "OL": {"discipline": .51}, "IDL": {"run_stop": .47, "pressure": .54}, "EDGE": {"pressure": .46, "run_stop": .36},
         "LB": {"run_stop": .42, "coverage": .12, "tackling": .21}, "CB": {"coverage": .22, "ball": .18, "tackling": .18}, "S": {"coverage": .26, "ball": .17, "run_stop": .42, "tackling": .22}}
DISCIPLINE = ("Discipline", "Holding and false start penalties per full game (fewer is better)")   # the one lineman stat that is both free and personal


def _counts(season, tables, weeks=None):
    """One row per player and team: opportunities and results this season, or in the given (first, last) weeks of it."""
    F = base.FRANCHISE

    def load(name):
        d = sources.load(name, season)
        return d[d.week.between(*weeks)] if weeks and "week" in d and not name.startswith("ngs") else d

    p = load("pbp")
    p[["posteam", "defteam"]] = p[["posteam", "defteam"]].replace(F)
    p["is_pass"] = p.qb_dropback == 1
    vol = p.groupby(["week", "posteam", "defteam"]).is_pass.agg(passes="sum", plays="size").reset_index()
    vol["runs"] = vol.plays - vol.passes
    s = tables["snaps"]
    s = s[(s.season == season) & s.week.between(p.week.min(), p.week.max())].dropna(subset=["gsis_id"])
    off = s[s.offense_pct > 0].merge(vol, left_on=["week", "team"], right_on=["week", "posteam"])
    dfn = s[s.defense_pct > 0].merge(vol, left_on=["week", "team"], right_on=["week", "defteam"])
    c = {}

    def add(name, keys, values):
        c[name] = pd.Series(np.asarray(values, float), index=pd.MultiIndex.from_arrays(keys)).groupby(level=[0, 1]).sum()

    add("routes", [off.gsis_id, off.team], off.offense_pct * off.passes)
    add("off_share", [off.gsis_id, off.team], off.offense_pct)
    add("def_share", [dfn.gsis_id, dfn.team], dfn.defense_pct)
    add("run_snaps", [dfn.gsis_id, dfn.team], dfn.defense_pct * dfn.runs)
    add("pass_snaps", [dfn.gsis_id, dfn.team], dfn.defense_pct * dfn.passes)
    d = p[p.is_pass & p.passer_player_id.notna()]
    add("qb_epa", [d.passer_player_id, d.posteam], d.qb_epa.fillna(0))
    add("dropbacks", [d.passer_player_id, d.posteam], np.ones(len(d)))
    d = d[d.cpoe.notna()]
    add("cpoe", [d.passer_player_id, d.posteam], d.cpoe)
    add("throws", [d.passer_player_id, d.posteam], np.ones(len(d)))
    d = p[p.is_pass & p.receiver_player_id.notna()]
    add("rec_yards", [d.receiver_player_id, d.posteam], d.yards_gained * d.complete_pass.fillna(0))
    add("rec_epa", [d.receiver_player_id, d.posteam], d.epa)
    add("targets", [d.receiver_player_id, d.posteam], np.ones(len(d)))
    runs = p[~p.is_pass & (p.success == 0)]
    stops = []
    for col, w in [("solo_tackle_1_player_id", 1), ("solo_tackle_2_player_id", 1), *((f"tackle_with_assist_{i}_player_id", .5) for i in (1, 2)), *((f"assist_tackle_{i}_player_id", .5) for i in (1, 2, 3, 4))]:
        stops.append(pd.DataFrame({"i": runs[col], "t": runs.defteam, "w": w}).dropna(subset=["i"]))
    stops = pd.concat(stops)
    add("stops", [stops.i, stops.t], stops.w)
    ids = tables["roster"].dropna(subset=["pfr_id"]).drop_duplicates("pfr_id", keep="last").set_index("pfr_id").gsis_id
    q = load("pfr_def")
    q["i"], q["team"] = q.pfr_player_id.map(ids), q.team.replace(F)
    q = q.dropna(subset=["i"])
    k = [q.i, q.team]
    add("pressures", k, q.def_pressures.fillna(0))
    add("yards_allowed", k, q.def_yards_allowed.fillna(0))
    add("made", k, q.def_tackles_combined.fillna(0))
    add("tries", k, q.def_tackles_combined.fillna(0) + q.def_missed_tackles.fillna(0))
    r = load("pfr_rush")
    r["i"], r["team"] = r.pfr_player_id.map(ids), r.team.replace(F)
    r = r.dropna(subset=["i"])
    add("yac", [r.i, r.team], r.rushing_yards_after_contact.fillna(0))
    add("carries", [r.i, r.team], r.carries)
    n = load("ngs_rushing")
    n["team"] = n.team_abbr.replace(F)
    n = n[n.rush_yards_over_expected.notna()]
    add("ryoe", [n.player_gsis_id, n.team], n.rush_yards_over_expected)
    add("ngs_carries", [n.player_gsis_id, n.team], n.rush_attempts)
    n = load("ngs_receiving")
    n["team"] = n.team_abbr.replace(F)
    add("sep", [n.player_gsis_id, n.team], n.avg_separation * n.targets)
    add("sep_n", [n.player_gsis_id, n.team], n.targets)
    out = pd.DataFrame(c).fillna(0)
    out.index.names = ["id", "team"]
    b = load("ball")
    b["team"] = b.team.replace(F)
    out["ball"] = b.groupby(["player_id", "team"]).ball.sum().reindex(out.index).fillna(0)
    line = r.groupby("team")[["rushing_yards_before_contact", "carries"]].sum()
    pas = load("pfr_pass")
    pas["team"] = pas.team.replace(F)
    db = p[p.is_pass].groupby("posteam").size()
    line = pd.DataFrame({"run_block": line.rushing_yards_before_contact / line.carries, "pass_block": 100 * (1 - pas.groupby("team").times_pressured.sum() / db)})
    return out.reset_index(), line, int(p.week.nunique())


def _rate(d, skill, prior=None, k=None):
    """Rate per opportunity. With a prior, small samples are pulled toward it."""
    num, den, trust = RATES[skill]
    k = trust if k is None else k
    mean = d[num].sum() / d[den].sum()
    return SCALE.get(skill, 1) * ((d[num] + k * (mean if prior is None else prior)) / (d[den] + k)).where(d[den] + k > 0)


def run(season, tables):
    players, contracts = sources.load("players"), sources.load("contracts")
    pos = positions(tables["snaps"].dropna(subset=["gsis_id"]), players, contracts)
    c, line, week = _counts(season, tables)
    c["pos"] = c.id.map(pos)
    c = c.dropna(subset=["pos"])
    pay, check = estimate(season, tables["snaps"], players, contracts, pos)

    # ---- team units ----
    units = {}
    for ps in POSITIONS:
        t = c[c.pos == ps].groupby("team").sum(numeric_only=True)
        frame = {}
        for sk in SKILLS[ps]:
            if ps == "OL":
                frame[sk] = line[sk]
            else:
                num, den, _ = RATES[sk]
                frame[sk] = SCALE.get(sk, 1) * t[num] / t[den]
        f = pd.DataFrame(frame)
        z = ((f - f.mean()) / f.std()).fillna(0)
        for sk in LOW_IS_GOOD & set(f):
            z[sk] = -z[sk]
        overall = (z * WEIGHT[ps]).sum(axis=1)
        overall /= overall.std()
        units[ps] = {"values": f, "z": z, "overall": overall, "rank": overall.rank(ascending=False).astype(int), "skill_rank": z.rank(ascending=False).astype(int), "average": f.mean()}

    # ---- players ----
    tot = c.groupby(["id", "pos"]).sum(numeric_only=True).reset_index()
    rows = []
    for ps in POSITIONS:
        d = tot[tot.pos == ps].set_index("id").copy()
        games = d.off_share if ps in ("QB", "RB", "WR", "TE", "OL") else d.def_share
        d["games_worth"] = games
        out = pd.DataFrame(index=d.index)
        regular = games >= .25 * week if ps not in ("RB", "WR", "TE") else games >= .2 * week
        if ps == "QB":
            regular = d.dropbacks >= 100
        for sk in SKILLS[ps]:
            if ps == "OL":
                break
            num, den, trust = RATES[sk]
            v = _rate(d, sk)
            ok = regular & (d[den] >= trust * .3)
            ref = v[ok]
            pc = v.map(lambda x: (ref < x).mean() + .5 * (ref == x).mean()) * 100
            out[sk] = (100 - pc if sk in LOW_IS_GOOD else pc).where(d[den] >= trust * .3)
            out[sk + "_raw"] = (SCALE.get(sk, 1) * d[num] / d[den]).where(d[den] > 0)
        if ps == "OL":
            f = sources.load("pen", season)
            f = f[f.penalty_type.isin(["Offensive Holding", "False Start"])].groupby("penalty_player_id").size()
            v = (f.reindex(d.index).fillna(0) / games).where(games >= 4)
            ref = v[regular]
            out["discipline"], out["discipline_raw"] = 100 - v.map(lambda x: (ref < x).mean() + .5 * (ref == x).mean()).where(v.notna()) * 100, v
        out["pos"], out["share"], out["regular"] = ps, games / week, regular
        rows.append(out)
    pl = pd.concat(rows)
    idle = pd.DataFrame([{"id": i, "pos": pos[i], "share": 0.0, "regular": False} for i in pay if i not in pl.index]).set_index("id")
    pl = pd.concat([pl, idle])   # on a roster but no snaps this season, usually hurt
    pl["pay"] = pl.index.map(pay)
    pl["pay_pct"] = pl.groupby("pos").pay.rank(pct=True) * 100
    return {"units": units, "players": pl, "pay": pay, "counts": c, "week": week, "pay_check": check, "positions": pos, "info": players.set_index("gsis_id"),
            "contracts": contracts, "line_spots": {i: OFFENSIVE_LINE[x] for i, x in zip(contracts.gsis_id, contracts.position) if x in OFFENSIVE_LINE}}


def project(panel, season):
    """Next year's likely impact, 0 to 100 within each position: learned from how earlier players' grades, snaps, pay and age turned out."""
    p = panel.sort_values(["id", "season"]).copy()
    g = p.groupby("id")
    p["grade1"], p["share1"] = g.grade.shift(), g.share.shift()
    p["next"] = p.set_index(["id", "season"]).index.map(p.assign(season=p.season - 1, v=p.share * p.grade.where(p.pos != "OL", 50).fillna(30)).drop_duplicates(["id", "season"]).set_index(["id", "season"]).v)
    x = np.column_stack([p.grade.fillna(40), p.grade1.fillna(p.grade).fillna(40), p.share.fillna(0) * 100, p.share1.fillna(p.share).fillna(0) * 100, p.pay_pct, (p.age.fillna(27) - 27).clip(lower=0)])
    ok = (p.season < season) & (p.pay_pct >= 30)
    have = ok & p.next.notna()   # players who left the league are not counted
    p["impact"] = Ridge(10).fit(x[have], p.next[have]).predict(np.nan_to_num(x))
    q = p[p.season == season].set_index("id")
    pool = q[q.pay_pct >= 30]
    return pd.Series({i: 100 * (pool.impact[pool.pos == r.pos] < r.impact).mean() for i, r in q.iterrows()})
