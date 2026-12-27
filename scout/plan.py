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

def _ahead(S, season, h):
    ix = S.set_index(["team", "season"]).s
    return pd.Series([ix.get((t, y + h), np.nan) if y + h < season else np.nan for t, y in zip(S.team, S.season)], index=S.index)


def outlook(S, season, draft):
    """How this year's strength and draft capital carried into later seasons since 1999."""
    value = pick_value(draft)
    d = draft.assign(t=draft.team.replace(PFR | base.FRANCHISE), v=value(draft.pick)).groupby(["t", "season"]).v.sum()
    S = S.copy()
    S["draft"] = [d.get((t, y + 1), np.nan) for t, y in zip(S.team, S.season)]
    fits = {}
    for h in YEARS:
        k = S.assign(next=_ahead(S, season, h)).dropna(subset=["next", "draft"])
        m = sm.OLS(k.next, sm.add_constant(k[["s", "draft"]])).fit()
        fits[h] = {"const": m.params["const"], "keep": m.params["s"], "draft": max(0, m.params["draft"]), "sd": float(np.sqrt(m.scale)), "avg": k.draft.mean(), "n": len(k), "t": m.tvalues["draft"]}
    past = S[S.season < season]
    odds = {k: LogisticRegression(C=1e6).fit(past[["s"]], past[k]) for k in POINTS}
    return S, value, fits, odds


def _residual(S, season, fits, h):
    """How much better or worse a team did than its strength and picks said it would."""
    f = fits[h]
    return _ahead(S, season, h) - f["const"] - f["keep"] * S.s - f["draft"] * S.draft


def quarterback(S, season, fits, tables, players):
    """What a returning quarterback's last four years add beyond team strength. Returns (points a year for one standard deviation, rating by player)."""
    q = tables["qb"].groupby(["player_id", "season"])[["epa", "plays"]].sum().reset_index()
    def rate(y):
        z = q[(q.season <= y) & (q.season > y - 4)].groupby("player_id")[["epa", "plays"]].sum()
        return z.epa / (z.plays + 300)          # 300 empty plays pull short records to average
    G = tables["games"]
    G = G[G.game_type == "REG"]
    r = pd.concat([G[["season", f"{s}_team", f"{s}_qb_id"]].set_axis(["season", "team", "id"], axis=1) for s in ("home", "away")]).dropna()
    main = r.groupby(["team", "season"]).id.agg(lambda x: x.mode().iloc[0])
    k = S[S.season.between(q.season.min() + 3, season)].copy()
    k["id"] = [main.get((t, y)) for t, y in zip(k.team, k.season)]
    k["r"] = np.nan
    for y in k.season.unique():
        k.loc[k.season == y, "r"] = k[k.season == y].id.map(rate(y))
    mid, sd = k[k.season < season].r.mean(), k[k.season < season].r.std()
    k["c"] = (k.r - mid) / sd * [float(main.get((t, y + 1)) == i) for t, y, i in zip(k.team, k.season, k.id)]
    gain = {}
    for h in YEARS:
        z = k.assign(v=_residual(k, season, fits, h)).dropna(subset=["v", "c"])
        m = sm.OLS(z.v, sm.add_constant(z[["c"]])).fit()
        gain[h] = {"gain": float(max(0, m.params["c"])), "t": float(m.tvalues["c"]), "n": len(z)}
    return gain, (rate(season) - mid) / sd


def veterans(S, season, fits, panel, players, trades):
    """What selling and buying a veteran did to later seasons, per 1% of the cap, and how many teams really sell."""
    x = trades[trades.pfr_id.notna()].copy()
    x["id"] = x.pfr_id.map(players.dropna(subset=["pfr_id"]).drop_duplicates("pfr_id").set_index("pfr_id").gsis_id)
    p = panel.drop_duplicates(["id", "season"]).assign(season=lambda d: d.season + 1)[["id", "season", "pay", "age", "pos"]]
    x = x.merge(p, on=["id", "season"])
    x = x[(x.pay >= 3) & (x.age >= 27) & (x.pos != "QB")]
    side = lambda c: x.assign(t=x[c].replace(PFR | base.FRANCHISE)).groupby(["t", "season"]).pay.agg(["sum", "size"])
    gave, got = side("gave"), side("received")
    k = S[(S.season >= x.season.min() - 1) & (S.season < season)].copy()
    k["sold"], k["bought"] = ([v["sum"].get((t, y + 1), 0) for t, y in zip(k.team, k.season)] for v in (gave, got))
    out = {}
    for h in YEARS:
        z = k.assign(v=_residual(k, season, fits, h)).dropna(subset=["v"])
        m = sm.OLS(z.v, sm.add_constant(z[["sold", "bought"]])).fit()
        out[h] = {"sold": float(m.params["sold"]), "sold_t": float(m.tvalues["sold"]), "bought": float(m.params["bought"]), "bought_t": float(m.tvalues["bought"]), "n": len(z)}
    return out, {"sellers": len(gave), "sold_three": int((gave["size"] >= 3).sum())}


_Z, _W = np.polynomial.hermite_e.hermegauss(21)
BASE = {"loss": .75, "gain": .2, "back": 1.0, "draft": 1.0, "qb": 1.0}
# Points a year lost for each 1% of the cap in veterans sold, from what followed 88 selling teams since 2019, smoothed over the years.
# "loss" trims it, because some of those teams were already on the way down when they sold.
LOSS = (.21, .14, .11, .06, 0)
BACK = ((9.5, 45), (8, 17), (5, 13), (0, 6))   # share of the cap a veteran 27 or older is worth -> median pick value teams really got since 2019


def chance(model, mean, sd):
    """Chance of an outcome when next strength is uncertain."""
    x = model.intercept_[0] + model.coef_[0, 0] * (mean + sd * _Z)
    return float((_W / (1 + np.exp(-x))).sum() / _W.sum())


def path(s, capital, qb, fits, odds, shift=(0,) * 5, picks=(0,) * 5, a=BASE):
    """Odds over five years. qb: points a year from a returning quarterback. shift: points added each year. picks: extra draft value landing before each year."""
    out = []
    for h in YEARS:
        f = fits[h]
        m = f["keep"] * s + f["draft"] * (capital - f["avg"]) + a["qb"] * qb[h - 1] + shift[h - 1] + a["draft"] * sum(fits[h - j]["draft"] * picks[j] for j in range(h))
        out.append({k: chance(odds[k], m, f["sd"]) for k in POINTS})
    return out


def directions(s, capital, qb, sell, room, fits, odds, a=BASE):
    """Four ways to go. Selling veterans costs points and brings picks. Going all in does the reverse, with cap room as its limit."""
    lost = lambda xs: [a["loss"] * v * sum(x["pct"] for x in xs) for v in LOSS]
    back = lambda xs: a["back"] * sum(x["back"] for x in xs)
    buy = min(16, max(6, 6 + .18 * room))     # % of the cap in veterans a team can take on
    late = -.5 if room < 20 else 0            # pushing cap charges back to pay for it hurts later
    ways = {
        # Teams that traded for veterans got almost nothing measurable back, so bought talent counts for far less than sold talent.
        "allin": ([a["gain"] * v * buy + y for v, y in zip(LOSS, (0, 0, late, late, 0))], (-a["back"] * 2 * buy, 0, 0, 0, 0)),
        "build": ([0] * 5, [0] * 5),
        "retool": ([-x for x in lost(sell[:1])], (back(sell[:1]), 0, 0, 0, 0)),
        # a worse record also moves next year's pick up, about two points of draft value for each point lost
        "tear": ([-x for x in lost(sell)], (back(sell), 2 * lost(sell)[0], 0, 0, 0)),
    }
    return {k: path(s, capital, qb, fits, odds, shift, picks, a) for k, (shift, picks) in ways.items()}


def score(years):
    return sum(FRESH ** h * (POINTS["title"] * y["title"] + POINTS["final"] * max(0, y["final"] - y["title"]) + POINTS["playoffs"] * y["playoffs"]) for h, y in enumerate(years))


def odds_of(years):
    return 1 - float(np.prod([1 - y["title"] for y in years]))


def ruled_out(playoffs, sell):
    """The few things no formula should be allowed to say. A team headed to the playoffs doesn't tear down."""
    return [k for k, no in (("tear", playoffs >= .5 or len(sell) < 2), ("retool", not sell)) if no]


def run(season, players, team, end, names, pay_next, ages, impact, order, hits, room, qbs, playoffs, tables, next_cap, panel):
    """qbs: team -> [{id, name, chance}], likeliest starter first. playoffs: team -> chance of making them this year."""
    g = games()
    S, value, fits, odds = outlook(seasons(g), season, sources.load("draft"))
    info = sources.load("players")
    gain, rating = quarterback(S, season, fits, tables, info)
    now = S[S.season == season].set_index("team")
    heat = coaches(S, season)
    out, inputs = {}, {}
    for t in now.index:
        mine = [o for o in order if o["owner"] == t]
        sell = []
        for i, p in players.iterrows():
            worth = pay_next.get(i, 0)
            if team.get(i) == t and end.get(i, 0) > season and (ages.get(i) or 0) >= OLD and worth >= 10 and impact.get(i, 0) >= 65 and p.pos != "QB":
                cap = hits.get(i, (0, 0))
                if cap[0] - cap[1] < -8:   # too much bonus money left behind to move him
                    continue
                pct = worth / next_cap * 100
                sell.append({"id": i, "name": names.get(i, i), "pos": p.pos, "age": round(ages[i], 1), "worth": round(worth, 1), "pct": round(pct, 1), "back": next(b for least, b in BACK if pct >= least), "end": int(end[i]), "saves": round(cap[0] - cap[1], 1)})
        # Best return for what is lost first. Even teams that sell move one or two such players; three is the most in all but a couple of cases.
        sell = sorted(sell, key=lambda x: (-x["back"] / x["pct"], -x["age"]))[:3]
        capital = float(sum(value(o["pick"]) for o in mine))
        q = (qbs.get(t) or [{"id": None, "name": None, "chance": 0.0}])[0]
        star = float(np.nan_to_num(rating.get(q["id"], 0)))
        lift = [gain[h]["gain"] * star * q["chance"] for h in YEARS]
        no = ruled_out(playoffs.get(t, 0), sell)
        inputs[t] = (float(now.s[t]), capital, lift, sell, room[t])
        rng = np.random.default_rng(1)
        d = directions(*inputs[t], fits, odds)
        allowed = [k for k in d if k not in no]
        wins = dict.fromkeys(d, 0)
        for _ in range(300):                 # the sizes above are rough, so vary them and see which way keeps winning
            a = {"loss": max(0, rng.normal(.75, .3)), "gain": rng.uniform(0, .4), "back": rng.uniform(.6, 1.5), "draft": max(0, rng.normal(1, .35)), "qb": max(0, rng.normal(1, .35))}
            r = directions(*inputs[t], fits, odds, a)
            wins[max(allowed, key=lambda k: score(r[k]))] += 1 / 300
        z = S[(S.team == t) & (S.season <= season)].sort_values("season")
        won, ring = z[z.pwin == 1].season.max(), z[z.title == 1].season.max()
        f1 = fits[1]
        out[t] = {"sure": {k: round(v, 2) for k, v in wins.items()}, "ruled_out": no, "strength": round(float(now.s[t]), 1), "place": int(now.s.rank(ascending=False)[t]), "playoffs": round(float(playoffs.get(t, 0)), 2),
                  "next": round(f1["keep"] * float(now.s[t]) + f1["draft"] * (capital - f1["avg"]) + lift[0], 1), "qb": {"name": q["name"], "chance": round(q["chance"], 2), "rating": round(star, 1)}, "settled": bool(q["chance"] >= .6),
                  "capital": round(capital), "sell": sell, "ways": d,
                  "coach": {"name": heat.coach[t], "years": int(heat.years[t]), "win": round(float(heat.win[t]), 3), "p": round(float(heat.p[t]), 2)},
                  "history": {"playoff_win": None if won != won else int(won), "title": None if ring != ring else int(ring), "coaches": int(z[z.season > season - 10].opened.nunique())}}
    # Exactly one team wins each year, so scale every team's odds until the staying-the-course league adds up.
    want = {"title": 1, "final": 2, "playoffs": 14}
    scale = [{o: want[o] / sum(x["ways"]["build"][h][o] for x in out.values()) for o in POINTS} for h in range(5)]
    for x in out.values():
        for k, years in x["ways"].items():
            p = [{o: min(.97, y[o] * f[o]) for o in POINTS} for y, f in zip(years, scale)]
            x["ways"][k] = {"points": round(score(p)), "title": round(odds_of(p), 4), "playoffs": round(float(np.mean([y["playoffs"] for y in p])), 3), "by_year": [round(y["title"], 4) for y in p]}
        x.update(choose(x))
    sold, count = veterans(S, season, fits, panel, info, sources.load("trades"))
    return {"teams": out, "fits": {h: {k: round(float(v), 4) for k, v in f.items()} for h, f in fits.items()}, "quarterback": gain, "veterans": sold, "sellers": count}


CLOSE = .005   # half a point of five-year title odds


def choose(x):
    """The direction, and whether it is a real choice. On a tie, a team keeps its players: selling needs a reason."""
    order = sorted((k for k in x["ways"] if k not in x["ruled_out"]), key=lambda k: -x["ways"][k]["points"])
    top, second = order[0], order[1] if len(order) > 1 else None
    close = second is not None and (x["ways"][top]["title"] - x["ways"][second]["title"] < CLOSE or x["sure"][top] < .6)
    if close and "build" in (top, second):
        top, second = "build", second if top == "build" else top
    return {"best": top, "close": bool(close), "other": second}
