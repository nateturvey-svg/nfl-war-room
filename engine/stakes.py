"""Which teams have their playoff seed locked up, and so little reason to play their starters?

Before each late-season week, the remaining games are flipped as fair coins 500 times.
A team counts as locked when it is in the playoffs almost every time and winning this
week barely changes its seed. Only results from earlier weeks are used.
"""
import numpy as np
import pandas as pd

from .data import CACHE
from .season import TEAMS, Standings

SIMS = 500


def last_week(season):
    return 18 if season >= 2021 else 17


def locked_teams(games, season, week):
    if week < last_week(season) - 3 or week > last_week(season):
        return set()
    rng = np.random.default_rng(season * 100 + week)
    g = games[(games.season == season) & (games.game_type == "REG")].sort_values(["gameday", "game_id"])
    fixed = [(r.home_team, r.away_team, .5 if r.home_score == r.away_score else float(r.home_score > r.away_score))
             for r in g[g.week < week].itertuples()]
    todo = [(r.home_team, r.away_team, r.week == week) for r in g[g.week >= week].itertuples()]
    spots = 7 if season >= 2020 else 6
    seed = {t: np.full(SIMS, 9) for t in TEAMS}
    won = {t: np.full(SIMS, -1.0) for t in TEAMS}
    for i in range(SIMS):
        flips = (rng.random(len(todo)) < .5).astype(float)
        st = Standings(fixed + [(h, a, w) for (h, a, _), w in zip(todo, flips)], rng)
        for (h, a, now), w in zip(todo, flips):
            if now:
                won[h][i], won[a][i] = w, 1 - w
        for conf in ("AFC", "NFC"):
            for k, t in enumerate(st.seeds(conf)):
                seed[t][i] = k + 1
    out = set()
    for t in TEAMS:
        w, l = seed[t][won[t] == 1], seed[t][won[t] == 0]
        if len(w) and len(l) and (seed[t] <= spots).mean() > .996:
            if .5 * sum(abs((w == k).mean() - (l == k).mean()) for k in range(1, 10)) < .1:
                out.add(t)
    return out


def table(games):
    """{(season, week): locked teams}. Past weeks never change, so they are cached."""
    f = CACHE / "locked.parquet"
    seen = {}
    if f.exists():
        for r in pd.read_parquet(f).itertuples():
            seen[(r.season, r.week)] = set(r.teams.split()) if r.teams else set()
    reg = games[(games.game_type == "REG") & (games.season >= 2016)]
    out, added = {}, False
    for (s, w), g in reg.groupby(["season", "week"]):
        if w < last_week(s) - 3:
            continue
        before = reg[(reg.season == s) & (reg.week < w)]
        if before.home_score.isna().any():
            continue  # too early to know
        if (s, w) not in seen:
            seen[(s, w)] = locked_teams(games, s, w)
            added = True
        out[(s, w)] = seen[(s, w)]
    if added:
        pd.DataFrame([{"season": s, "week": w, "teams": " ".join(sorted(t))} for (s, w), t in seen.items()]).to_parquet(f, index=False)
    return out
