"""Turn raw data into pre-game ratings for every team.

Games are walked in date order. A game's features are read *before* its result
is used, so no feature contains anything that was unknown at kickoff.
"""
from collections import defaultdict, deque

import numpy as np
import pandas as pd

from . import stakes
from .outlook import both
from .situations import Situations

# name -> (label, plain-English meaning)
FEATURES = {
    "elo": ("Overall strength (Elo)", "Who they beat and by how much, adjusted for opponent"),
    "pass_off": ("Passing offense", "Expected points added per dropback, opponent-adjusted"),
    "pass_def": ("Pass defense", "Expected points allowed per dropback, opponent-adjusted"),
    "rush_off": ("Rushing offense", "Expected points added per carry, opponent-adjusted"),
    "rush_def": ("Run defense", "Expected points allowed per carry, opponent-adjusted"),
    "turnovers": ("Turnover margin", "Takeaways minus giveaways per game"),
    "qb_change": ("QB change", "This week's starter vs. the QBs who produced the recent stats"),
    "avail_off": ("Offense health", "Share of usual offensive snaps still on the active roster (QB excluded)"),
    "avail_def": ("Defense health", "Share of usual defensive snaps still on the active roster"),
    "rest": ("Rest", "Extra days of rest"),
    "locked": ("Seed locked up", "Playoff seed already settled, so starters often rest (last 4 weeks only)"),
    "home": ("Home field", "Playing at home (0 at a neutral site)"),
}
PARAMS = dict(halflife=14.0, offseason=0.65, prior_games=3.0, elo_k=20.0, elo_carry=0.67,
              qb_halflife=500.0, qb_prior=200.0, qb_replacement=-0.06, snap_window=6)
PLAYING = {"ACT", "INA", "DEV"}   # on the team
DRESSED = {"ACT", "DEV"}          # INA = on the inactive list, announced 90 minutes before kickoff (recorded since 2019)
QUESTIONABLE = 0.69               # share of "Questionable" players who dressed, 2019-2026
OUT = {"Out", "Doubtful"}
AVERAGE_POINTS = 22.5             # a typical team's score; only the starting point for the scoring ratings


class Ratings:
    """Everything known about every team up to the last processed game."""

    def __init__(self, tables, params=None):
        self.p = {**PARAMS, **(params or {})}
        self.elo = defaultdict(lambda: 1500.0)
        self.sums = defaultdict(lambda: defaultdict(lambda: [0.0, 0.0]))  # team -> stat -> [weighted sum, weight]
        self.qb = {}                                                      # player -> [epa, plays]
        self.qb_mix = defaultdict(lambda: defaultdict(float))             # team -> player -> decayed plays
        self.snaps = defaultdict(lambda: deque(maxlen=self.p["snap_window"]))
        self.season = None
        self.team_rows = {(r.season, r.week, r.team): r for r in tables["team"].itertuples()}
        self.qb_rows = self._group(tables["qb"], ["player_id", "plays", "epa"])
        self.snap_rows = self._group(tables["snaps"], ["gsis_id", "player", "position", "offense_pct", "defense_pct"])
        ros = tables["roster"]
        self.on_team = {k: set(v) for k, v in ros[ros.status.isin(DRESSED)].groupby(["season", "week", "team"]).gsis_id}
        inj = tables["injuries"]
        self.ruled_out = {k: set(v) for k, v in inj[inj.report_status.isin(OUT)].groupby(["season", "week", "team"]).gsis_id}
        self.league = tables["team"].groupby("season")[["pass_epa", "dropbacks", "rush_epa", "carries"]].sum()

    @staticmethod
    def _group(df, cols):
        return {k: list(g[cols].itertuples(index=False, name=None)) for k, g in df.groupby(["season", "week", "team"])}

    # ---- reading ratings ----
    def rate(self, team, stat):
        s, w = self.sums[team][stat]
        return s / (w + self.p["prior_games"])  # shrinks toward league average (0) when there is little data

    def qb_rating(self, player):
        epa, plays = self.qb.get(player, (0.0, 0.0))
        k = self.p["qb_prior"]
        return (epa + k * self.p["qb_replacement"]) / (plays + k)

    def qb_change(self, team, starter):
        mix = self.qb_mix[team]
        total = sum(mix.values())
        if not total or not isinstance(starter, str):
            return 0.0
        usual = sum(self.qb_rating(q) * w for q, w in mix.items()) / total
        return self.qb_rating(starter) - usual

    def usual_snaps(self, team):
        """player -> [name, position, avg offensive share, avg defensive share] over recent games."""
        games = self.snaps[team]
        use = {}
        for g in games:
            for pid, name, pos, off, dfn in g:
                row = use.setdefault(pid, [name, pos, 0.0, 0.0])
                row[2] += (off or 0) / len(games)
                row[3] += (dfn or 0) / len(games)
        return use

    def availability(self, team, available):
        """Share of recent offensive (non-QB) and defensive snaps whose player is available.
        available: a set of players, or player -> chance of playing."""
        if not isinstance(available, dict):
            available = dict.fromkeys(available, 1.0)
        off = [0.0, 0.0]
        dfn = [0.0, 0.0]
        for pid, (_, pos, o, d) in self.usual_snaps(team).items():
            here = available.get(pid, 0.0)
            if pos != "QB":
                off[0] += o * here
                off[1] += o
            dfn[0] += d * here
            dfn[1] += d
        return (off[0] / off[1] if off[1] else 1.0), (dfn[0] / dfn[1] if dfn[1] else 1.0)

    def team_features(self, team, starter, available):
        ao, ad = self.availability(team, available) if available is not None else (np.nan, np.nan)
        return {"elo": self.elo[team] / 100, "pass_off": self.rate(team, "pass_off"), "pass_def": self.rate(team, "pass_def"),
                "rush_off": self.rate(team, "rush_off"), "rush_def": self.rate(team, "rush_def"),
                "turnovers": self.rate(team, "turnovers"), "qb_change": self.qb_change(team, starter),
                "avail_off": ao, "avail_def": ad}

    def scoring(self, team):
        """Points scored and allowed per game against average, adjusted for opponent. Used only for expected scores."""
        return {"points_for": self.rate(team, "points_for"), "points_against": self.rate(team, "points_against")}

    # ---- updating ratings ----
    def start_season(self, season):
        if self.season is not None and season != self.season:
            for t in list(self.elo):
                self.elo[t] = 1500 + self.p["elo_carry"] * (self.elo[t] - 1500)
            for stats in self.sums.values():
                for v in stats.values():
                    v[0] *= self.p["offseason"]
                    v[1] *= self.p["offseason"]
        self.season = season

    def _add(self, team, stat, value):
        d = 0.5 ** (1 / self.p["halflife"])
        v = self.sums[team][stat]
        v[0] = v[0] * d + value
        v[1] = v[1] * d + 1

    def is_locked(self, g):
        teams = self.locked.get((g.season, g.week), ()) if g.game_type == "REG" else ()
        return g.home_team in teams, g.away_team in teams

    def win_chance(self, g):
        diff = self.elo[g.home_team] - self.elo[g.away_team] + (0 if g.location == "Neutral" else 45)
        return 1 / (1 + 10 ** (-diff / 400))

    def update(self, g):
        h, a, margin = g.home_team, g.away_team, g.home_score - g.away_score
        hfa = 0 if g.location == "Neutral" else 45
        diff = self.elo[h] + hfa - self.elo[a]
        expected = 1 / (1 + 10 ** (-diff / 400))
        won = 0.5 if margin == 0 else float(margin > 0)
        blowout = np.log(max(abs(margin), 1) + 1) * 2.2 / ((diff if margin > 0 else -diff) * 0.001 + 2.2)
        shift = self.p["elo_k"] * blowout * (won - expected)
        self.elo[h] += shift
        self.elo[a] -= shift

        usual = {t: self.scoring(t) for t in (h, a)}
        edge = 0 if g.location == "Neutral" else 1   # home teams score about a point more, and allow a point less
        for t, o, pts in ((h, a, g.home_score - edge), (a, h, g.away_score + edge)):
            self._add(t, "points_for", pts - AVERAGE_POINTS - usual[o]["points_against"])
            self._add(o, "points_against", pts - AVERAGE_POINTS - usual[t]["points_for"])

        rows = {t: self.team_rows.get((g.season, g.week, t)) for t in (h, a)}
        if all(rows.values()):
            # League averages use the previous season, which is always complete.
            past = g.season - 1 if g.season - 1 in self.league.index else g.season
            lg = self.league.loc[past]
            lg_pass, lg_rush = lg.pass_epa / lg.dropbacks, lg.rush_epa / lg.carries
            before = {t: {s: self.rate(t, s) for s in ("pass_off", "pass_def", "rush_off", "rush_def")} for t in (h, a)}
            for t, o in ((h, a), (a, h)):
                r = rows[t]
                p = r.pass_epa / max(r.dropbacks, 1) - lg_pass
                u = r.rush_epa / max(r.carries, 1) - lg_rush
                # *_def ratings are "points saved", so higher is better everywhere.
                self._add(t, "pass_off", p + before[o]["pass_def"])
                self._add(o, "pass_def", before[t]["pass_off"] - p)
                self._add(t, "rush_off", u + before[o]["rush_def"])
                self._add(o, "rush_def", before[t]["rush_off"] - u)
                self._add(t, "turnovers", rows[o].giveaways - r.giveaways)
        d = 0.5 ** (1 / self.p["halflife"])
        for t in (h, a):
            key = (g.season, g.week, t)
            for q in self.qb_mix[t]:
                self.qb_mix[t][q] *= d
            for pid, plays, epa in self.qb_rows.get(key, []):
                keep = 0.5 ** (plays / self.p["qb_halflife"])
                old = self.qb.get(pid, (0.0, 0.0))
                self.qb[pid] = (old[0] * keep + epa, old[1] * keep + plays)
                self.qb_mix[t][pid] += plays
            if key in self.snap_rows:
                self.snaps[t].append(self.snap_rows[key])


def matchup(home, away, home_rest=7, away_rest=7, neutral=False, locked=()):
    """Home-minus-away differences: the model's input for one game.
    locked: teams whose playoff seed is already settled, as (home is locked, away is locked)."""
    x = {k: home[k] - away[k] for k in home}
    x["rest"] = float(np.clip(home_rest - away_rest, -7, 7))
    x["locked"] = float(locked[0]) - float(locked[1]) if locked else 0.0
    x["home"] = 0.0 if neutral else 1.0
    return x


def build_history(tables, params=None):
    """Return (training table with one row per finished game, final Ratings)."""
    r = Ratings(tables, params)
    games = tables["games"]
    games = games[(games.season >= 2005) & games.home_score.notna()].sort_values(["gameday", "game_id"])
    sit = r.situations = Situations(tables["games"])
    r.locked = stakes.table(tables["games"])
    out = []
    for g in games.itertuples():
        r.start_season(g.season)
        sit.start(g.season)
        if g.season >= 2016:  # weekly rosters are unreliable before 2016
            feats = []
            for t, qb in ((g.home_team, g.home_qb_id), (g.away_team, g.away_qb_id)):
                k = (g.season, g.week, t)
                on = r.on_team.get(k)
                feats.append(r.team_features(t, qb, None if on is None else on - r.ruled_out.get(k, set())))
            x = matchup(*feats, g.home_rest, g.away_rest, g.location == "Neutral",
                        r.is_locked(g))
            sums = both(*({**f, **r.scoring(t)} for f, t in zip(feats, (g.home_team, g.away_team))))
            sums = {f"both_{k}": v for k, v in sums.items()}
            out.append({"game_id": g.game_id, "season": g.season, "week": g.week, "game_type": g.game_type,
                        "home_team": g.home_team, "away_team": g.away_team, "margin": g.home_score - g.away_score, "total": g.home_score + g.away_score,
                        **x, **sums, **sit.gaps(g)})
        if g.season >= 2015:
            sit.update(g, r.win_chance(g))
        r.update(g)
    return pd.DataFrame(out), r
