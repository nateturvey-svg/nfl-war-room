"""What each team should do, and what it will probably do.

The advice comes from how past teams fared: which starting points led to titles, what draft capital was worth later,
what trading up returned. The prediction comes from what general managers and owners have actually done.
"""
import numpy as np
import pandas as pd
import statsmodels.api as sm
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from engine import data as base

from . import sources

YEARS = range(1, 6)
POINTS = {"title": 1_000_000, "final": 100_000, "playoffs": 10_000}   # a Super Bowl win outweighs everything else
PER_POINT = 25                 # $M of player value for one point a game: a full cap buys about 13 points over a replacement team
FRESH = .95                    # a title this year is worth slightly more than one next year
OLD = 28
PFR = {"GNB": "GB", "KAN": "KC", "LVR": "LV", "RAI": "LV", "NOR": "NO", "NWE": "NE", "PHO": "ARI", "RAM": "LA", "SDG": "LAC", "SFO": "SF", "TAM": "TB"}


def games():
    g = sources.load("coaches")
    rows = []
    for s, o, home in (("home", "away", 1), ("away", "home", -1)):
        m = g[f"{s}_score"] - g[f"{o}_score"]
        rows.append(pd.DataFrame({"season": g.season, "week": g.week, "type": g.game_type, "team": g[f"{s}_team"].replace(base.FRANCHISE), "opp": g[f"{o}_team"].replace(base.FRANCHISE),
                                  "coach": g[f"{s}_coach"], "margin": m - home * 2.2 * (g.location == "Home"), "win": (m > 0) + .5 * (m == 0)}))
    return pd.concat(rows, ignore_index=True).sort_values(["season", "week"])


def seasons(g):
    """One row per team and season: schedule-adjusted margin, and how far the team got."""
    out = []
    for y, z in g[g.type == "REG"].groupby("season"):
        r = z.groupby("team").margin.mean()
        for _ in range(20):
            r = z.assign(v=z.margin.clip(-21, 21) + z.opp.map(r)).groupby("team").v.mean()
            r -= r.mean()
        x = z.groupby("team")
        out.append(pd.DataFrame({"season": y, "team": r.index, "s": r.values, "win": x.win.mean().values, "coach": x.coach.last().values, "opened": x.coach.first().values}))
    S = pd.concat(out, ignore_index=True)
    made = lambda z: pd.MultiIndex.from_frame(S[["team", "season"]]).isin(pd.MultiIndex.from_frame(z[["team", "season"]])).astype(int)
    S["playoffs"], S["final"] = made(g[g.type != "REG"]), made(g[g.type == "SB"])
    S["title"] = made(g[(g.type == "SB") & (g.win == 1)])
    S["pwin"] = made(g[(g.type != "REG") & (g.win == 1)])
    return S


def pick_value(d):
    """Career value an average pick returns, by slot (2000-2018 drafts)."""
    z = d[d.season.between(2000, 2018)]
    c = np.polyfit(np.log(z.pick), z.w_av.fillna(0), 2)
    return lambda k: np.maximum(np.polyval(c, np.log(np.asarray(k, float))), .5)


# ---- coaches ----

def _coach_rows(S):
    ix = S.set_index(["team", "season"])
    rows = []
    for x in S[S.season >= 2001].itertuples():
        n = 0
        while (x.team, x.season - n - 1) in ix.index and ix.coach[x.team, x.season - n - 1] == x.coach:
            n += 1
        past = [ix.win[x.team, x.season - k] for k in range(1, n + 1)][:2]
        nxt = ix.opened.get((x.team, x.season + 1))
        rows.append({"team": x.team, "season": x.season, "coach": x.coach, "win": x.win, "years": n + 1, "past": np.mean(past) if past else .45, "first": int(n == 0), "long": int(n >= 5),
                     "recent": int(any(ix.playoffs[x.team, x.season - k] for k in range(min(n, 2) + 1))), "interim": int(x.coach != x.opened), "gone": np.nan if nxt is None else float(nxt != x.coach)})
    return pd.DataFrame(rows)


COACH = ["win", "past", "first", "long", "recent", "interim"]
_fit = lambda X, y: make_pipeline(StandardScaler(), LogisticRegression()).fit(X, y)


def coaches(S, season, check=False):
    d = _coach_rows(S)
    k = d[d.gone.notna() & (d.season < season)]
    if check:
        return pd.concat([k[k.season == y].assign(p=_fit(k[k.season < y][COACH], k[k.season < y].gone).predict_proba(k[k.season == y][COACH])[:, 1]) for y in range(2010, season)])
    now = d[d.season == season]
    return now.assign(p=_fit(k[COACH], k.gone).predict_proba(now[COACH])[:, 1]).set_index("team")


# ---- players whose contracts are up ----

STAY = ["lpay", "age", "over30", "share", "g", "star"]


def expiring(panel, season, check=False):
    """Chance each player with an expiring contract stays with his team."""
    d = sources.load("deals")
    d = d.assign(end=d.year + d.yrs - 1)
    rows = []
    for y in range(int(panel.season.min()), season):
        q = d[d.year <= y].sort_values(["year", "end"]).drop_duplicates("gsis_id", keep="last").set_index("gsis_id").end
        m = panel[panel.season == y]
        rows.append(m[(m.id.map(q) <= y) & (m.share >= .15) & (y - m.rookie >= 2)])
    x = lambda p: p.assign(lpay=np.log(p.pay.clip(lower=.1)), over30=(p.age - 30).clip(lower=0), g=p.grade.fillna(45), star=(p.pay_pct - 90).clip(lower=0), age=p.age.fillna(27), share=p.share.fillna(0))
    a = x(pd.concat(rows))
    nxt = panel.assign(season=panel.season - 1).set_index(["id", "season"]).team_start
    a["stay"] = (nxt.reindex(pd.MultiIndex.from_frame(a[["id", "season"]])).values == a.team_end).astype(int)
    if check:
        return pd.concat([a[a.season == y].assign(p=_fit(a[a.season < y][STAY], a[a.season < y].stay).predict_proba(a[a.season == y][STAY])[:, 1]) for y in range(2021, season)])
    now = x(panel[(panel.season == season) & panel.pay.gt(0)])
    return pd.Series(_fit(a[STAY], a.stay).predict_proba(now[STAY])[:, 1], index=now.id)


# ---- directions ----

def outlook(S, season, draft):
    """How this year's strength, draft capital and a young quarterback carried into later seasons since 1999."""
    value = pick_value(draft)
    d = draft.assign(t=draft.team.replace(PFR | base.FRANCHISE), v=value(draft.pick)).groupby(["t", "season"]).v.sum()
    S = S.copy()
    S["draft"] = [d.get((t, y + 1), np.nan) for t, y in zip(S.team, S.season)]
    ix = S.set_index(["team", "season"]).s
    fits = {}
    for h in YEARS:
        k = S[S.season < season].assign(next=[ix.get((t, y + h), np.nan) if y + h < season else np.nan for t, y in zip(S[S.season < season].team, S[S.season < season].season)]).dropna(subset=["next", "draft"])
        m = sm.OLS(k.next, sm.add_constant(k[["s", "draft"]])).fit()
        fits[h] = {"keep": m.params["s"], "draft": max(0, m.params["draft"]), "sd": float(np.sqrt(m.scale)), "avg": k.draft.mean(), "n": len(k), "t": m.tvalues["draft"]}
    past = S[S.season < season]
    odds = {k: LogisticRegression(C=1e6).fit(past[["s"]], past[k]) for k in POINTS}
    return S, value, fits, odds


_Z, _W = np.polynomial.hermite_e.hermegauss(21)
BASE = {"point": PER_POINT, "waste": .5, "back": 1.0, "draft": 1.0}


def chance(model, mean, sd):
    """Chance of an outcome when next strength is uncertain."""
    x = model.intercept_[0] + model.coef_[0, 0] * (mean + sd * _Z)
    return float((_W / (1 + np.exp(-x))).sum() / _W.sum())


def path(s, capital, fits, odds, shift=(0,) * 5, picks=(0,) * 5, draft=1.0):
    """Odds over five years. shift: points added each year. picks: extra draft value landing before each year."""
    out = []
    for h in YEARS:
        f = fits[h]
        m = f["keep"] * s + f["draft"] * (capital - f["avg"]) + shift[h - 1] + draft * sum(fits[h - j]["draft"] * picks[j] for j in range(h))
        out.append({k: chance(odds[k], m, f["sd"]) for k in POINTS})
    return out


def directions(s, capital, sell, room, fits, odds, a=BASE):
    """Four ways to go. Sold veterans cost points now and bring picks. Going all in does the reverse, with cap room as its limit."""
    fade = (1, .6, .3, 0, 0)                 # a veteran's help fades within three years
    def drop(xs):                            # talent lost, less what the freed cap money buys back
        return sum(x["worth"] - (1 - a["waste"]) * min(max(x["saves"], 0), x["worth"]) for x in xs) / a["point"]
    # Free agent spending has shown no link to later results (2012-2025), so bought talent counts for only part of its price.
    buy = min(55, max(20, 20 + .6 * room))   # $M of talent a team can take on; past a small amount it needs real room
    late = -.5 if room < 20 else 0           # pushing cap charges back to pay for it hurts later
    lost = drop(sell)
    back = lambda xs: a["back"] * sum(v["back"] for v in xs)
    ways = {
        "allin": (tuple(x * (1 - a["waste"]) * buy / a["point"] + y for x, y in zip(fade, (0, 0, late, late, 0))), (-a["back"] * buy * .7, 0, 0, 0, 0)),
        "build": ((0,) * 5, (0,) * 5),
        "retool": (tuple(-x * drop(sell[:2]) for x in fade), (back(sell[:2]), 0, 0, 0, 0)),
        # a worse record also moves next year's pick up, about two points of draft value for each point lost
        "tear": (tuple(-x * lost for x in fade), (back(sell), 2 * lost, 0, 0, 0)),
    }
    return {k: path(s, capital, fits, odds, shift, picks, a["draft"]) for k, (shift, picks) in ways.items()}


def score(years):
    return sum(FRESH ** h * (POINTS["title"] * y["title"] + POINTS["final"] * max(0, y["final"] - y["title"]) + POINTS["playoffs"] * y["playoffs"]) for h, y in enumerate(years))


def run(season, players, team, end, names, pay_next, ages, impact, order, hits, room, qb):
    g = games()
    S, value, fits, odds = outlook(seasons(g), season, sources.load("draft"))
    now = S[S.season == season].set_index("team")
    heat = coaches(S, season)
    out = {}
    for t in now.index:
        mine = [o for o in order if o["owner"] == t]
        sell = []
        for i, p in players.iterrows():
            worth = pay_next.get(i, 0)
            if team.get(i) == t and end.get(i, 0) > season and (ages.get(i) or 0) >= OLD and worth >= 10 and impact.get(i, 0) >= 65 and p.pos != "QB":
                cap = hits.get(i, (0, 0))
                if cap[0] - cap[1] < -8:   # too much bonus money left behind to move him
                    continue
                back = 22 if worth >= 24 else 13 if worth >= 16 else 7   # typical pick value teams got for veterans 28 and over since 2019
                sell.append({"id": i, "name": names.get(i, i), "pos": p.pos, "age": round(ages[i], 1), "worth": round(worth, 1), "back": back, "end": int(end[i]), "saves": round(cap[0] - cap[1], 1)})
        sell = sorted(sell, key=lambda x: -x["worth"])[:5]
        capital = float(sum(value(o["pick"]) for o in mine))
        d = directions(float(now.s[t]), capital, sell, room[t], fits, odds)
        z = S[(S.team == t) & (S.season <= season)].sort_values("season")
        won = z[z.pwin == 1].season.max()
        ring = z[z.title == 1].season.max()
        # Judgment calls the averages can't make: don't blow up a winner, or a team with its quarterback, or a roster with little to sell.
        strong, settled = now.s[t], qb.get(t, 0) >= .6
        allowed = [k for k in d if not (k == "tear" and (strong > 1 or settled and strong > -5 or len(sell) < 3) or k == "retool" and not sell or k == "allin" and (strong < 0 or not settled))]
        rng = np.random.default_rng(1)
        wins = dict.fromkeys(d, 0)
        for _ in range(300):                 # the sizes above are rough, so vary them and see which way keeps winning
            a = {"point": rng.uniform(20, 33), "waste": rng.uniform(.2, .8), "back": rng.uniform(.6, 1.5), "draft": max(0, rng.normal(1, .35))}
            r = directions(float(now.s[t]), capital, sell, room[t], fits, odds, a)
            wins[max(allowed, key=lambda k: score(r[k]))] += 1 / 300
        out[t] = {"best": max(wins, key=wins.get), "sure": {k: round(v, 2) for k, v in wins.items()}, "settled": bool(settled), "ruled_out": [k for k in d if k not in allowed], "strength": round(float(now.s[t]), 1), "place": int(now.s.rank(ascending=False)[t]), "capital": round(capital), "sell": sell, "ways": d,
                  "coach": {"name": heat.coach[t], "years": int(heat.years[t]), "win": round(float(heat.win[t]), 3), "p": round(float(heat.p[t]), 2)},
                  "history": {"playoff_win": None if won != won else int(won), "title": None if ring != ring else int(ring), "coaches": int(z[z.season > season - 10].coach.nunique())}}
    # Exactly one team wins each year, so scale every team's odds until the staying-the-course league adds up.
    want = {"title": 1, "final": 2, "playoffs": 14}
    scale = [{o: want[o] / sum(x["ways"]["build"][h][o] for x in out.values()) for o in POINTS} for h in range(5)]
    for x in out.values():
        for k, years in x["ways"].items():
            p = [{o: min(.97, y[o] * f[o]) for o in POINTS} for y, f in zip(years, scale)]
            x["ways"][k] = {"points": round(score(p)), "title": round(1 - float(np.prod([1 - y["title"] for y in p])), 4), "playoffs": round(float(np.mean([y["playoffs"] for y in p])), 3), "by_year": [round(y["title"], 4) for y in p]}
    return {"teams": out, "fits": {h: {k: round(float(v), 4) for k, v in f.items()} for h, f in fits.items()}}
