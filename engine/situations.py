"""Recent form, head-to-head and fatigue, all known before kickoff."""
from collections import defaultdict
from math import asin, cos, radians, sin, sqrt

import numpy as np

# stadium id -> (latitude, longitude, hours from Eastern time)
PLACES = {
    "ATL00": (33.76, -84.40, 0), "ATL97": (33.76, -84.40, 0), "BAL00": (39.28, -76.62, 0), "BOS00": (42.09, -71.26, 0),
    "BUF00": (42.77, -78.79, 0), "CAR00": (35.23, -80.85, 0), "CHI98": (41.86, -87.62, -1), "CIN00": (39.10, -84.52, 0),
    "CLE00": (41.51, -81.70, 0), "DAL00": (32.75, -97.09, -1), "DEN00": (39.74, -105.02, -2), "DET00": (42.34, -83.05, 0),
    "GNB00": (44.50, -88.06, -1), "HOU00": (29.68, -95.41, -1), "IND00": (39.76, -86.16, 0), "JAX00": (30.32, -81.64, 0),
    "KAN00": (39.05, -94.48, -1), "LAX01": (33.95, -118.34, -3), "LAX97": (33.86, -118.26, -3), "LAX99": (34.01, -118.29, -3),
    "MIA00": (25.96, -80.24, 0), "MIN01": (44.97, -93.26, -1), "MIN98": (44.98, -93.22, -1), "NAS00": (36.17, -86.77, -1),
    "NOR00": (29.95, -90.08, -1), "NYC01": (40.81, -74.07, 0), "OAK00": (37.75, -122.20, -3), "PHI00": (39.90, -75.17, 0),
    "PHO00": (33.53, -112.26, -2), "PIT00": (40.45, -80.02, 0), "SDG00": (32.78, -117.12, -3), "SEA00": (47.60, -122.33, -3),
    "SFO01": (37.40, -121.97, -3), "STL00": (38.63, -90.19, -1), "TAM00": (27.98, -82.50, 0), "VEG00": (36.09, -115.18, -3),
    "WAS00": (38.91, -76.86, 0),
    # outside the US
    "LON00": (51.56, -0.28, 5), "LON01": (51.46, -0.34, 5), "LON02": (51.60, -0.07, 5), "GER00": (48.22, 11.62, 6),
    "MUN01": (48.22, 11.62, 6), "FRA00": (50.07, 8.65, 6), "BER00": (52.51, 13.24, 6), "DUB00": (53.36, -6.25, 5),
    "PAR00": (48.92, 2.36, 6), "MAD01": (40.45, -3.69, 6), "MEX00": (19.30, -99.15, -1), "SAO00": (-23.55, -46.47, 2),
    "RIO00": (-22.91, -43.23, 2), "MEL00": (-37.82, 144.98, 15),
}
ABROAD = {"LON00", "LON01", "LON02", "GER00", "MUN01", "FRA00", "BER00", "DUB00", "PAR00", "MAD01", "MEX00", "SAO00", "RIO00", "MEL00"}
SUPER_BOWL = {2026: "LAX01", 2027: "ATL97"}  # season -> stadium; add new ones as they come up
# nflverse lists these overseas games at the home team's own stadium.
MISLABELED = {(2025, 1, "LAC"): "SAO00", (2025, 4, "PIT"): "DUB00", (2025, 5, "CLE"): "LON02", (2025, 6, "NYJ"): "LON02",
              (2025, 7, "JAX"): "LON00", (2025, 10, "IND"): "BER00", (2025, 11, "MIA"): "MAD01"}
BY_NAME = {"Tottenham": "LON02", "Wembley": "LON00"}

FACTORS = {
    "form_margin": ("Recent form: margin", "Average scoring margin, last 3 games (each capped at 21)"),
    "form_wins": ("Recent form: wins", "Share of the last 3 games won"),
    "form_surprise": ("Recent form: vs. expected", "Wins above what team strength predicted, last 3 games"),
    "h2h": ("Head-to-head", "Average margin in the last 3 meetings of these teams (within 4 seasons)"),
    "since_bye": ("Weeks since bye", "Games in a row since the last break of 11+ days"),
    "after_bye": ("Bye in last 3 weeks", "Had a break of 11+ days before this game or either of the last two"),
    "trip": ("This week's trip", "Thousands of miles from home to this game"),
    "miles3": ("Recent travel", "Thousands of miles flown, round trip, for the last 3 games"),
    "zones": ("Time zones crossed", "Hours of time change for this game"),
    "road3": ("Recent road games", "Games away from home among the last 3"),
    "abroad": ("Recent game abroad", "Played outside the US in the last 3 games with no bye since"),
}


def venue(g):
    fixed = MISLABELED.get((g.season, g.week, g.home_team))
    if fixed:
        return fixed
    if g.location == "Neutral":
        for word, place in BY_NAME.items():
            if word in str(g.stadium):
                return place
    return g.stadium_id


def miles(a, b):
    (la1, lo1, _), (la2, lo2, _) = PLACES[a], PLACES[b]
    la1, lo1, la2, lo2 = map(radians, (la1, lo1, la2, lo2))
    h = sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2
    return 7918 * asin(sqrt(h))


class Situations:
    def __init__(self, games):
        games = games[games.season >= 2015]
        own = games[games.location != "Neutral"]
        self.home = own.groupby(["season", "home_team"]).stadium_id.agg(lambda s: s.mode()[0]).to_dict()
        self.log = defaultdict(list)  # team -> this season's games so far
        self.met = defaultdict(list)  # pair -> [(season, team, margin)]
        self.season = None

    def _trip(self, team, g):
        base, there = self.home[(g.season, team)], venue(g)
        gap = abs(PLACES[base][2] - PLACES[there][2])
        return miles(base, there) / 1000, min(gap, 24 - gap), there

    def team(self, team, opponent, g, rest):
        """`rest` is days since the last game."""
        past = self.log[team]
        last = past[-3:]                                # travel includes scheduled games not yet played
        played = [p for p in past if p["played"]][-3:]  # form uses real results only
        mean = lambda k, default: float(np.mean([p[k] for p in played])) if played else default
        run = 0
        if rest < 11:
            for p in reversed(past):
                run += 1
                if p["rest"] >= 11:
                    break
        since = past[-run:] if run else []
        meetings = [m if t == team else -m for s, t, m in self.met[frozenset((team, opponent))] if s >= g.season - 4][-3:]
        trip, zones, _ = self._trip(team, g)
        return {"form_margin": mean("margin", 0.0), "form_wins": mean("won", 0.5), "form_surprise": mean("surprise", 0.0),
                "h2h": float(np.mean(meetings)) if meetings else 0.0, "since_bye": float(run),
                "after_bye": float(bool(past) and (rest >= 11 or any(p["rest"] >= 11 and i > 0 for i, p in enumerate(past) if i >= len(past) - 2))),
                "trip": trip, "miles3": 2 * sum(p["trip"] for p in last), "zones": float(zones),
                "road3": float(sum(p["away"] for p in last)), "abroad": float(any(p["abroad"] for p in since[-3:]))}

    def gaps(self, g):
        h = self.team(g.home_team, g.away_team, g, g.home_rest)
        a = self.team(g.away_team, g.home_team, g, g.away_rest)
        d = {k: h[k] - a[k] for k in h}
        d["h2h"] = h["h2h"]  # already home minus away
        return d

    def start(self, season):
        if season != self.season:
            self.log.clear()
            self.season = season

    def schedule(self, g):
        """Log the travel and rest of a game that has not been played yet."""
        for t, r in ((g.home_team, g.home_rest), (g.away_team, g.away_rest)):
            self._record(t, g, r, played=False)

    def _record(self, t, g, rest, played=True, **result):
        trip, _, there = self._trip(t, g)
        self.log[t].append({"played": played, "rest": rest, "trip": trip, "away": there != self.home[(g.season, t)],
                            "abroad": there in ABROAD, **result})

    def update(self, g, expected_home):
        """expected_home: the strength ratings' chance of a home win before this game."""
        m = g.home_score - g.away_score
        won = .5 if m == 0 else float(m > 0)
        for t, s, w, e, r in ((g.home_team, 1, won, expected_home, g.home_rest), (g.away_team, -1, 1 - won, 1 - expected_home, g.away_rest)):
            self._record(t, g, r, margin=float(np.clip(s * m, -21, 21)), won=w, surprise=w - e)
        self.met[frozenset((g.home_team, g.away_team))].append((g.season, g.home_team, float(np.clip(m, -21, 21))))
