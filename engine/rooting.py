"""What each game left means to every team: the season's odds if one side wins, and if the other does.

Uses the same simulated seasons as the published odds. For one game, the seasons are split by who
won it, and each half is averaged. A win also hints that the winner is better than its rating, which
carries into its later games, so these can differ by a point or two from the What if page.
"""
from pathlib import Path

import numpy as np
import pandas as pd

from .season import TEAMS

BOARDS = Path(__file__).resolve().parent.parent / "data" / "boards"
SPOT = {t: i for i, t in enumerate(TEAMS)}
NOISE = 4        # leave out a swing smaller than this many standard errors
LEAST = {"playoffs": .01, "division": .01, "seed1": .01, "picks": .2}   # or too small to care about


def first_rounders(season):
    """Who owns next year's first-round picks: {owner: [(teams the pick can come from, which of them)]}.

    "Which" is 0 for a normal pick. Swapped picks have two teams: 0 is the better pick, 1 the worse one."""
    own = {t: t for t in TEAMS}
    f = BOARDS / f"traded_picks_{season + 1}.csv"
    if f.exists():
        m = pd.read_csv(f)
        own.update(m[m["round"] == 1].set_index("original").owner)
    out, swaps = {t: [] for t in TEAMS}, {}
    for t, o in own.items():
        if "_OR_" in o:
            swaps.setdefault(o, []).append(t)
        else:
            out[o].append(((t,), 0))
    for who, teams in swaps.items():
        for i, o in enumerate(reversed(who.split("_OR_"))):
            out[o].append((tuple(sorted(teams)), i))
    return out


def swings(runs, owners):
    """{game_id: {team: {what: [if home wins, if away wins]}}}, only where the game clearly matters.

    playoffs, division, seed1: chances. picks: the average spot of that team's first-round picks, added up."""
    slot = runs["slot"]
    picks = np.stack([sum((np.sort(slot[:, [SPOT[t] for t in teams]], 1)[:, i] for teams, i in owners[o]), np.zeros(len(slot)))
                      for o in TEAMS], 1)
    seed = runs["seed"]
    what = {"playoffs": seed > 0, "division": (seed > 0) & (seed <= 4), "seed1": seed == 1, "picks": picks}
    out = {}
    for j, game in enumerate(runs["games"]):
        home = runs["home_won"][:, j] == 1
        n = home.sum(), (~home).sum()
        if min(n) < 100:
            continue
        here = out[game] = {}
        for k, v in what.items():
            v = v.astype(float)
            h, a = v[home].mean(0), v[~home].mean(0)
            error = np.sqrt(v[home].var(0) / n[0] + v[~home].var(0) / n[1])
            for i in np.flatnonzero((np.abs(h - a) >= LEAST[k]) & (np.abs(h - a) > NOISE * error)):
                here.setdefault(TEAMS[i], {})[k] = [float(h[i]), float(a[i])]
    return out
