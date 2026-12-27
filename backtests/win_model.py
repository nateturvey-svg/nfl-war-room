"""How far ahead can the win model see? python -m backtests.win_model   (about two minutes, no downloads)

Replays every season since 2018. At the start of each week it freezes what was known on Tuesday (ratings,
last week's roster, last week's quarterback) and forecasts every game left, with a model trained only on
earlier seasons. That sets the two sizes in engine/outlook.py and checks them on seasons left out of the fit.
Results go to data/boards/win_tests.json.
"""
import json
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import pandas as pd

from engine import data, features, model, outlook
from engine.season import last_week, simulate

OUT = Path(__file__).resolve().parent.parent / "data" / "boards" / "win_tests.json"
FIRST = 2018
CHECK_WEEKS = (5, 9, 13, 16)
SIMS = 1500

# Tested on 2018-2026, each season predicted by a model trained only on earlier ones. The code isn't kept.
# "gain" is thousandths of log loss per game (positive is better) and "se" its standard error.
REJECTED = [
    ("Injuries weighted by position", "Ten separate position groups", -3.5, 1.3, "Worse. Too many weights for the games available."),
    ("Injuries weighted by position", "Snaps weighted by what each position is paid", 0.5, 0.5, "Could be luck: worse in 2018-21, better since."),
    ("Dropping the three weakest factors", "No turnovers, pass defense or run defense", 0.7, 0.7, "Could be luck, and it picked 0.3 points fewer winners."),
    ("Better defensive numbers", "Success rate allowed, from every play", 0.0, 0.5, "No difference."),
    ("Better defensive numbers", "Points allowed per play, with turnovers and blowouts toned down", 0.1, 0.3, "No difference."),
    ("Better defensive numbers", "Pressure rate, added", -0.6, 0.6, "No help."),
    ("Division games", "Less home edge in division games", -0.5, 0.2, "Slightly worse."),
    ("Visiting fans", "Less home edge when the visitor is close, a rival, better, a big draw, or the home team is out of it", 0.0, 0.1, "No help. Since 2016 the edge barely moved."),
    ("Replacement quarterbacks", "Extra credit for a new starter's own play, his team's results, or more starts", -0.4, 0.4, "No help. His rating already moves with every start."),
    ("Domes and weather", "Dome, cold and wind together, even using the actual weather", -1.0, 1.0, "No help."),
    ("Wind and playing style", "Strong wind against passing and running strength, run-heavy play calling and deep passing", -0.4, 0.3, "No help. Wind now trims expected scores only."),
    ("Late season", "Teams already eliminated", -0.1, 0.1, "No help."),
    ("Late season", "Teams with something still to play for", -0.1, 0.4, "No help."),
    ("Late season", "Extra weight on injuries from Week 14", -0.8, 0.7, "No help."),
    ("Recent form", "Last three games: margin, wins and wins above expectation", -0.1, 0.4, "No help."),
    ("Fatigue", "Byes, travel, time zones, road trips and games abroad", 0.3, 1.3, "Could be luck: better in 2018-21, worse since."),
    ("Recent form and fatigue", "Both together, plus head-to-head results", -0.3, 1.3, "No help."),
]


class Tuesday(features.Ratings):
    """Ratings plus the two things a Tuesday forecast has to guess: who is on the team and who starts."""

    def __init__(self, tables):
        super().__init__(tables)
        ros = tables["roster"]
        self.roster = {k: set(v) for k, v in ros[ros.status.isin(features.PLAYING)].groupby(["season", "week", "team"]).gsis_id}
        self.started = {}

    def guess(self, team, season, week):
        on = next((self.roster[k] for w in range(week - 1, max(week - 5, 0), -1) if (k := (season, w, team)) in self.roster),
                  self.roster.get((season, week, team), set()))
        qb = self.started.get(team)
        if qb not in on:   # the healthy quarterback who has played the most lately
            qb = max((q for q in self.qb_mix[team] if q in on), key=lambda q: self.qb_mix[team][q], default=None)
        f = self.team_features(team, qb, on)
        if qb is None:     # nobody with a track record: rate him as a typical backup
            mix = self.qb_mix[team]
            usual = sum(self.qb_rating(q) * w for q, w in mix.items()) / max(sum(mix.values()), 1e-9)
            f["qb_change"] = self.p["qb_replacement"] - usual
        return f


def freeze(tables, history):
    """(season, week) -> (each team's strength, home weight, rest weight); and one row per game per week it was forecast from."""
    r = Tuesday(tables)
    games = tables["games"]
    r.locked = features.stakes.table(games)
    games = games[(games.season >= 2005) & games.home_score.notna()].sort_values(["gameday", "game_id"])
    fits = {s: model.train(history[history.season < s]) for s in range(FIRST, int(history.season.max()) + 1)}
    snaps, rows = {}, []
    for g in games.itertuples():
        r.start_season(g.season)
        key = (g.season, g.week)
        if g.season >= FIRST and key not in snaps:
            w = dict(zip(model.COLS, fits[g.season].coef))
            left = games[(games.season == g.season) & (games.week >= g.week)]
            strength = {}
            for t in set(left.home_team) | set(left.away_team):
                f = r.guess(t, *key)
                strength[t] = sum(w[c] * f[c] for c in outlook.STRENGTH)
            snaps[key] = (strength, w["home"], w["rest"])
            for x in left.itertuples():
                lock = r.is_locked(x) if x.week == g.week else (False, False)
                fixed = (w["rest"] * np.clip(x.home_rest - x.away_rest, -7, 7) + w["home"] * (x.location != "Neutral")
                         + w["locked"] * (float(lock[0]) - float(lock[1])))
                rows.append((g.season, g.week, x.week - g.week, x.game_type, x.game_id, x.home_team, x.away_team,
                             strength[x.home_team] - strength[x.away_team], fixed, x.home_score - x.away_score))
        r.update(g)
        r.started[g.home_team], r.started[g.away_team] = g.home_qb_id, g.away_qb_id
    return snaps, pd.DataFrame(rows, columns=["season", "made", "ahead", "kind", "game_id", "home", "away", "gap", "fixed", "margin"])


def loss(z, won):
    return np.logaddexp(0, np.where(won, -z, z))


def fit_fade(d):
    d = d[d.margin != 0]
    grid = np.arange(0, .121, .001)
    return float(grid[np.argmin([loss(np.exp(-k * d.ahead) * d.gap + d.fixed, d.margin > 0).mean() for k in grid])])


def fit_wobble(d, fade):
    """How much more teams' remaining records vary than independent games would. Returned as a shift per team."""
    d = d[(d.kind == "REG") & (d.made <= 14)]
    p = outlook.sigmoid(np.exp(-fade * d.ahead) * d.gap + d.fixed)
    miss = np.where(d.margin == 0, .5, d.margin > 0) - p
    both = pd.concat([pd.DataFrame({"s": d.season, "w": d.made, "t": t, "miss": sign * miss, "var": p * (1 - p)})
                      for t, sign in ((d.home, 1), (d.away, -1))])
    a = both.groupby(["s", "w", "t"])[["miss", "var"]].sum()
    return float(np.sqrt(max((a.miss ** 2 - a["var"]).sum() / (a["var"] ** 2).sum(), 0)))


def calibration(d, fade):
    """For each distance: how often favorites given 70% or more won, before and after the trim."""
    d = d[d.margin != 0]
    won = d.margin.values > 0
    old = (d.gap + d.fixed).values
    new = (np.exp(-d.season.map(fade) * d.ahead) * d.gap + d.fixed).values
    out = []
    for lo, hi in ((0, 0), (1, 2), (3, 4), (5, 8), (9, 21)):
        m = d.ahead.between(lo, hi).values
        row = {"from": lo, "to": hi, "games": int(d.game_id[m].nunique()), "accuracy": float(((new > 0) == won)[m].mean()),
               "gain": float((loss(old, won) - loss(new, won))[m].mean() * 1000)}
        for name, z in (("before", old), ("after", new)):
            sure = m & (np.abs(z) > outlook.logit(.7))
            row[name] = {"said": float(outlook.sigmoid(np.abs(z[sure])).mean()), "won": float(((z > 0) == won)[sure].mean()), "forecasts": int(sure.sum())}
        out.append(row)
    return out


def replay(job):
    """Playoff and title odds as they would have been, from one week of one past season."""
    games, (season, week), (strength, home, rest), fade, wobble = job
    now = games[games.season == season]
    done = now.week < week
    now = now.assign(home_score=now.home_score.where(done), away_score=now.away_score.where(done))
    now = now[(now.game_type == "REG")]
    chance = lambda h, a, wait, neutral, days: float(outlook.sigmoid(
        np.exp(-fade * wait) * (strength[h] - strength[a]) + rest * np.clip(days, -7, 7) + home * (not neutral)))
    left = {g.game_id: chance(g.home_team, g.away_team, g.week - week, g.location == "Neutral", g.home_rest - g.away_rest)
            for g in now[~done.loc[now.index]].itertuples()}
    wait = {r: last_week(season) + 1 + i - week for i, r in enumerate(outlook.ROUNDS)}
    table, _ = simulate(now, left, lambda h, a, n, bye, r: chance(h, a, wait[r], n, 7 * bye), SIMS, wobble=wobble)
    return season, week, table


def score_odds(tables, snaps, fade, wobble):
    """Log loss of the title and playoff odds, before and after. Seven-team fields only started in 2020, so earlier seasons sit out."""
    g = tables["games"]
    seasons = [s for s in fade.index if s >= 2020 and g[(g.season == s) & (g.game_type == "SB")].home_score.notna().any()]
    keys = [(s, w) for s in seasons for w in CHECK_WEEKS]
    slim = g[g.season.isin(seasons)]
    jobs = [(slim, k, snaps[k], f(k[0]), s(k[0])) for f, s in ((lambda y: 0.0, lambda y: 0.0), (fade.get, wobble.get)) for k in keys]
    with Pool() as pool:
        runs = pool.map(replay, jobs, chunksize=1)
    out = {}
    for name, part in (("before", runs[:len(keys)]), ("after", runs[len(keys):])):
        title, top, field = [], [], []
        for s, w, t in part:
            sb = g[(g.season == s) & (g.game_type == "SB")].iloc[0]
            champ = sb.home_team if sb.home_score > sb.away_score else sb.away_team
            made = set(g[(g.season == s) & (g.game_type.isin(["WC", "DIV"]))][["home_team", "away_team"]].values.ravel())
            safe = lambda p: (p * SIMS + .5) / (SIMS + 1)   # nobody is ever quite 0% or 100%
            title.append(-np.log(safe(t[champ]["champion"])))
            fav = max(t, key=lambda k: t[k]["champion"])
            top.append((t[fav]["champion"], fav == champ))
            for k, x in t.items():
                p = safe(x["playoffs"])
                field.append(-np.log(p if k in made else 1 - p))
        out[name] = {"title_loss": float(np.mean(title)), "playoff_loss": float(np.mean(field)),
                     "favorite_said": float(np.mean([a for a, _ in top])), "favorite_won": float(np.mean([b for _, b in top]))}
    return out | {"seasons": len(seasons), "weeks": list(CHECK_WEEKS)}


def main():
    tables = data.load()
    history, _ = features.build_history(tables)
    snaps, d = freeze(tables, history)
    seasons = sorted(d.season.unique())
    # Each season is judged with sizes fitted on the other seasons.
    fade = pd.Series({s: fit_fade(d[d.season != s]) for s in seasons})
    wobble = pd.Series({s: fit_wobble(d[d.season != s], fade[s]) for s in seasons})
    bt = model.backtest(history, seasons)
    now = d[(d.ahead == 0) & (d.margin != 0)]
    lines = model.backtest(history, range(FIRST, seasons[-1]))   # margins: learn on earlier seasons, test on the next
    errors = {"margin": [], "total": [], "flat": []}
    for s in seasons[1:]:
        test = bt[bt.season == s]
        m = outlook.ScoreModel().fit(history[history.season < s], lines[lines.season < s])
        total = m.total(test[[f"both_{c}" for c in outlook.TOTAL_COLS]].values)
        errors["margin"] += list(np.abs(test.margin - m.points * outlook.logit(test.prob)))
        errors["total"] += list(np.abs(test.total - total))
        errors["flat"] += list(np.abs(test.total - history[history.season == s - 1].total.mean()))
    e = np.array(errors["margin"])
    result = {
        "seasons": [int(seasons[0]), int(seasons[-1])],
        "fade": {"all": fit_fade(d), "low": float(fade.min()), "high": float(fade.max())},
        "wobble": {"all": fit_wobble(d, fit_fade(d)), "low": float(wobble.min()), "high": float(wobble.max())},
        "timing": {"games": len(now), "tuesday": float((((now.gap + now.fixed) > 0) == (now.margin > 0)).mean()),
                   "kickoff": model.score(bt)["accuracy"]},
        "ahead": calibration(d, fade),
        "odds": score_odds(tables, snaps, fade, wobble),
        "score": {"games": len(e), "margin_miss": float(e.mean()), "within_7": float((e <= 7).mean()), "total_miss": float(np.mean(errors["total"])),
                  "total_miss_if_average": float(np.mean(errors["flat"]))},
        "rejected": [dict(zip(("idea", "tried", "gain", "se", "result"), r)) for r in REJECTED],
    }
    OUT.write_text(json.dumps(json.loads(pd.Series(result).to_json(double_precision=4)), indent=1), encoding="utf-8")
    return result


if __name__ == "__main__":
    r = main()
    print(json.dumps({k: v for k, v in r.items() if k != "rejected"}, indent=1, default=float))
