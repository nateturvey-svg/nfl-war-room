"""Play out the rest of the season thousands of times: standings, seeds, playoffs."""
from collections import Counter, defaultdict
from functools import lru_cache
from math import exp

import numpy as np

from .outlook import ROUNDS, amp, logit

DIVISIONS = {
    "AFC East": ["BUF", "MIA", "NE", "NYJ"], "AFC North": ["BAL", "CIN", "CLE", "PIT"],
    "AFC South": ["HOU", "IND", "JAX", "TEN"], "AFC West": ["DEN", "KC", "LAC", "LV"],
    "NFC East": ["DAL", "NYG", "PHI", "WAS"], "NFC North": ["CHI", "DET", "GB", "MIN"],
    "NFC South": ["ATL", "CAR", "NO", "TB"], "NFC West": ["ARI", "LA", "SEA", "SF"],
}
DIV = {t: d for d, ts in DIVISIONS.items() for t in ts}
CONF = {t: d[:3] for t, d in DIV.items()}
TEAMS = sorted(DIV)
NAMES = {
    "ARI": "Arizona Cardinals", "ATL": "Atlanta Falcons", "BAL": "Baltimore Ravens", "BUF": "Buffalo Bills",
    "CAR": "Carolina Panthers", "CHI": "Chicago Bears", "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns",
    "DAL": "Dallas Cowboys", "DEN": "Denver Broncos", "DET": "Detroit Lions", "GB": "Green Bay Packers",
    "HOU": "Houston Texans", "IND": "Indianapolis Colts", "JAX": "Jacksonville Jaguars", "KC": "Kansas City Chiefs",
    "LA": "Los Angeles Rams", "LAC": "Los Angeles Chargers", "LV": "Las Vegas Raiders", "MIA": "Miami Dolphins",
    "MIN": "Minnesota Vikings", "NE": "New England Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
    "NYJ": "New York Jets", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers", "SEA": "Seattle Seahawks",
    "SF": "San Francisco 49ers", "TB": "Tampa Bay Buccaneers", "TEN": "Tennessee Titans", "WAS": "Washington Commanders"}


class Standings:
    """Standings for one finished set of results: [(home, away, home points won)], 1 / 0.5 / 0."""

    def __init__(self, results, rng):
        self.vs = defaultdict(lambda: defaultdict(list))  # team -> opponent -> results
        self.rng = rng
        for h, a, w in results:
            self.vs[h][a].append(w)
            self.vs[a][h].append(1 - w)
        self.pct = {t: self._pct(t, self.vs[t]) for t in TEAMS}
        self._cache = {}

    def _pct(self, t, opponents):
        r = [x for o in opponents for x in self.vs[t].get(o, ())]
        return sum(r) / len(r) if r else 0.0

    def _memo(self, name, t, fn):
        k = (name, t)
        if k not in self._cache:
            self._cache[k] = fn()
        return self._cache[k]

    def div_pct(self, t):
        return self._memo("div", t, lambda: self._pct(t, [o for o in self.vs[t] if DIV[o] == DIV[t]]))

    def conf_pct(self, t):
        return self._memo("conf", t, lambda: self._pct(t, [o for o in self.vs[t] if CONF[o] == CONF[t]]))

    def sov(self, t):
        def f():
            won = [self.pct[o] for o, r in self.vs[t].items() for x in r if x == 1]
            return sum(won) / len(won) if won else 0.0
        return self._memo("sov", t, f)

    def sos(self, t):
        def f():
            opp = [self.pct[o] for o, r in self.vs[t].items() for _ in r]
            return sum(opp) / len(opp) if opp else 0.0
        return self._memo("sos", t, f)

    def _h2h(self, group, wildcard):
        if wildcard and len(group) > 2:  # only a clean sweep (or being swept) counts
            out = {}
            for t in group:
                rec = [self.vs[t].get(o) for o in group if o != t]
                sweep = all(rec) and all(x == 1 for r in rec for x in r)
                swept = all(rec) and all(x == 0 for r in rec for x in r)
                out[t] = 1 if sweep else -1 if swept else 0
            return out
        if any(not self.vs[t].get(o) for t in group for o in group if o != t):
            return {t: 0 for t in group}
        return {t: self._pct(t, [o for o in group if o != t]) for t in group}

    def _common(self, group, wildcard):
        shared = set.intersection(*(set(self.vs[t]) for t in group))
        if wildcard and min(sum(len(self.vs[t][o]) for o in shared) for t in group) < 4:
            return {t: 0 for t in group}
        return {t: self._pct(t, shared) for t in group}

    def best(self, group, wildcard):
        """The winner of a tie, following the NFL order. After any team drops out, start over."""
        group = list(group)
        steps = [lambda g: self._h2h(g, wildcard)]
        if not wildcard:
            steps += [lambda g: {t: self.div_pct(t) for t in g}, lambda g: self._common(g, False),
                      lambda g: {t: self.conf_pct(t) for t in g}]
        else:
            steps += [lambda g: {t: self.conf_pct(t) for t in g}, lambda g: self._common(g, True)]
        steps += [lambda g: {t: self.sov(t) for t in g}, lambda g: {t: self.sos(t) for t in g}]
        while len(group) > 1:
            for step in steps:
                v = step(group)
                top = max(v.values())
                keep = [t for t in group if v[t] > top - 1e-9]
                if len(keep) < len(group):
                    group = keep
                    break
            else:  # the remaining steps use points; a coin flip is close enough
                return group[self.rng.integers(len(group))]
        return group[0]

    def _top(self, pool, wildcard):
        hi = max(self.pct[t] for t in pool)
        tied = [t for t in pool if self.pct[t] > hi - 1e-9]
        if wildcard and len(tied) > 1:  # one team per division goes into a wild-card tie
            by = defaultdict(list)
            for t in tied:
                by[DIV[t]].append(t)
            tied = [self.best(ts, False) for ts in by.values()]
        return tied[0] if len(tied) == 1 else self.best(tied, wildcard)

    def seeds(self, conf):
        winners = [self._top(ts, False) for d, ts in DIVISIONS.items() if d.startswith(conf)]
        rest = [t for t in TEAMS if CONF[t] == conf and t not in winners]
        out = []
        while winners:
            out.append(self._top(winners, True))
            winners.remove(out[-1])
        for _ in range(3):
            out.append(self._top(rest, True))
            rest.remove(out[-1])
        return out


def _split_level(teams, st):
    """Teams level on record and schedule, first to pick first: the better team by the NFL's tiebreakers picks later."""
    left, out = list(teams), []
    while len(left) > 1:
        if len({DIV[t] for t in left}) == 1:
            win = st.best(left, False)
        elif len({CONF[t] for t in left}) == 1:
            win = st.best(left, True)
        else:  # across conferences: head to head, common games, then strength of victory
            group = left
            for step in (lambda g: st._h2h(g, True), lambda g: st._common(g, True), lambda g: {t: st.sov(t) for t in g}):
                v = step(group)
                group = [t for t in group if v[t] > max(v.values()) - 1e-9]
            win = group[0]  # the remaining steps use points or a coin flip
        out.append(win)
        left.remove(win)
    return left + out[::-1]


def order_today(games, rng):
    """The draft order if the season ended now, as groups of teams with equal records: [[team, ...], ...].

    Teams outside the playoff field come first, then playoff teams by the round they went out in (teams still
    alive go last). Inside each: worst record first, and between equal records the easier schedule picks first,
    counting games already played, as the NFL's own standings do.
    """
    reg = games[(games.game_type == "REG") & games.home_score.notna()]
    st = Standings([(g.home_team, g.away_team, 0.5 if g.home_score == g.away_score else float(g.home_score > g.away_score))
                    for g in reg.itertuples()], rng)
    out_in = {t: 0 for t in TEAMS} | {t: 9 for c in ("AFC", "NFC") for t in st.seeds(c)}
    for g in games[(games.game_type != "REG") & games.home_score.notna()].itertuples():
        out_in[g.away_team if g.home_score > g.away_score else g.home_team] = {"WC": 1, "DIV": 2, "CON": 3, "SB": 4}[g.game_type]
    tiers = defaultdict(list)
    for t in TEAMS:
        tiers[out_in[t], round(st.pct[t], 9)].append(t)
    groups = []
    for _, teams in sorted(tiers.items()):
        level = defaultdict(list)
        for t in teams:
            level[round(st.sos(t), 9)].append(t)
        groups.append([t for _, ts in sorted(level.items()) for t in _split_level(ts, st)])
    return groups


def last_week(season):
    return 18 if season >= 2021 else 17


def simulate(games, week_prob, playoff_prob, sims=10_000, seed=2026, wobble=0.0, runs=None):
    """games: this season's schedule. week_prob: {game_id: P(home wins)} for unplayed games.
    playoff_prob(home, away, neutral, home_bye, round): model probability; round is one of ROUNDS.
    wobble: how far a team's true strength may sit from its rating. Each simulated season draws one
    shift per team and keeps it, so a team that is better than it looks stays better all the way.
    runs: an empty dict to fill with what happened in every simulated season (see engine/rooting.py)."""
    rng = np.random.default_rng(seed)
    reg = games[games.game_type == "REG"]
    done = reg[reg.home_score.notna()]
    fixed = [(g.home_team, g.away_team, 0.5 if g.home_score == g.away_score else float(g.home_score > g.away_score))
             for g in done.itertuples()]
    todo = [(g.home_team, g.away_team, week_prob[g.game_id]) for g in reg[reg.home_score.isna()].itertuples()]
    # Playoff games already played are facts, not simulations.
    known = {frozenset((g.home_team, g.away_team)): g.home_team if g.home_score > g.away_score else g.away_team
             for g in games[(games.game_type != "REG") & games.home_score.notna()].itertuples()}
    stretch = amp(wobble)
    push = lru_cache(None)(lambda *k: stretch * float(logit(playoff_prob(*k))))
    spot = {t: i for i, t in enumerate(TEAMS)}
    shift = rng.normal(0, wobble, (sims, len(TEAMS))) if wobble else np.zeros((sims, len(TEAMS)))

    def play(home, away, rnd, neutral=False, bye=False):
        k = known.get(frozenset((home, away)))
        if k:
            return k
        z = push(home, away, neutral, bye, rnd) + now[spot[home]] - now[spot[away]]
        return home if rng.random() < 1 / (1 + exp(-z)) else away

    count = {k: Counter() for k in ("playoffs", "division", "seed1", "divisional", "conf_game", "super_bowl", "champion")}
    wins, seeds_seen, finals = defaultdict(float), defaultdict(Counter), Counter()
    met = defaultdict(Counter)   # (round, team) -> who it played there

    def meet(rnd, *pairs):
        for a, b in pairs:
            met[rnd, a][b] += 1
            met[rnd, b][a] += 1

    draws = rng.random((sims, len(todo)))
    if todo:
        h, a = ([spot[g[i]] for g in todo] for i in (0, 1))
        chance = 1 / (1 + np.exp(-(stretch * logit(np.array([p for *_, p in todo])) + shift[:, h] - shift[:, a])))
        home_won = (draws < chance).astype(float)
    if runs is not None:
        runs.update(home_won=home_won if todo else np.zeros((sims, 0)), games=list(reg[reg.home_score.isna()].game_id),
                    seed=np.zeros((sims, len(TEAMS)), int), slot=np.zeros((sims, len(TEAMS)), int))
        done_st = Standings(fixed, rng) if not todo else None
    fixed_seeds = {c: Standings(fixed, rng).seeds(c) for c in ("AFC", "NFC")} if not todo else None
    for i in range(sims):
        now = shift[i]
        results = fixed + [(h, a, home_won[i, j]) for j, (h, a, _) in enumerate(todo)]
        for h, a, w in results:
            wins[h] += w
            wins[a] += 1 - w
        st = None if fixed_seeds else Standings(results, rng)
        champs, lost = [], {}
        for conf in ("AFC", "NFC"):
            s = fixed_seeds[conf] if fixed_seeds else st.seeds(conf)
            rank = {t: k for k, t in enumerate(s)}
            for t in s:
                seeds_seen[t][rank[t] + 1] += 1
            count["playoffs"].update(s)
            count["division"].update(s[:4])
            count["seed1"][s[0]] += 1
            meet("WC", *((s[j], s[7 - j]) for j in (1, 2, 3)))
            left = sorted([s[0], *(play(s[j], s[7 - j], "WC") for j in (1, 2, 3))], key=rank.get)
            # The NFL reseeds: the top seed always hosts the lowest seed left.
            count["divisional"].update(left)
            meet("DIV", (left[0], left[3]), (left[1], left[2]))
            two = sorted([play(left[0], left[3], "DIV", bye=True), play(left[1], left[2], "DIV")], key=rank.get)
            count["conf_game"].update(two)
            meet("CON", two)
            champs.append(play(*two, "CON"))
            if runs is not None:
                for t in s:
                    runs["seed"][i, spot[t]] = rank[t] + 1
                    lost[t] = 1 + (t in left) + (t in two) + (t == champs[-1])
        count["super_bowl"].update(champs)
        meet("SB", champs)
        finals[tuple(champs)] += 1
        winner = play(*champs, "SB", neutral=True)
        count["champion"][winner] += 1
        if runs is not None:   # draft order: worst record first, easier schedule breaking ties, then by playoff exit
            lost[winner] = 5
            x = st or done_st
            for k, t in enumerate(sorted(TEAMS, key=lambda t: (lost.get(t, 0), x.pct[t], x.sos(t)))):
                runs["slot"][i, spot[t]] = k + 1
    table = {t: {"wins": wins[t] / sims, **{k: c[t] / sims for k, c in count.items()},
                 "seed": seeds_seen[t].most_common(1)[0][0] if seeds_seen[t] else None,
                 # likeliest opponents in each round, as a share of the seasons in which the team played that round
                 "meets": {r: [[o, n / met[r, t].total()] for o, n in met[r, t].most_common(2)] for r in ROUNDS if met[r, t]}}
             for t in TEAMS}
    return table, finals.most_common(10)
