"""How sure to be about games that are weeks away, and what score to expect.

Two things make a distant game harder to call than this week's. Ratings get stale, so the
strength gap between the teams is trimmed for every week ahead. And a team can turn out better
or worse than its ratings all season long, so the season simulation gives each team one random
strength shift per simulated season. Both sizes come from past seasons: python -m backtests.win_model
"""
import numpy as np

FADE = 0.053     # share of the strength gap lost per week ahead
WOBBLE = 0.53    # typical size of a team's hidden strength shift, in log-odds
STRENGTH = ["elo", "pass_off", "pass_def", "rush_off", "rush_def", "turnovers", "qb_change", "avail_off", "avail_def"]
ROUNDS = ("WC", "DIV", "CON", "SB")
TOTAL_COLS = ["points_for", "points_against", "pass_off", "pass_def", "rush_off", "rush_def", "qb_change", "avail_off", "avail_def"]
WIND = 5.2         # total points lost per 10 mph of wind above CALM, from games in 2018-23. Check: python -m backtests.wind
CALM = 10          # mph. Lighter wind than this made no difference
TOTAL_SEASONS = 6   # scoring drifts over the years, so only recent seasons set the total


def sigmoid(z):
    return 1 / (1 + np.exp(-z))


def logit(p):
    return np.log(p / (1 - p))


def fade(weeks_ahead):
    return float(np.exp(-FADE * max(weeks_ahead, 0)))


def amp(wobble=WOBBLE):
    """Stretches the log-odds so that, averaged over the random shifts, a game keeps its stated chance."""
    return float(np.sqrt(1 + np.pi / 8 * 2 * wobble ** 2))


def soften(push, weeks_ahead):
    """Factor pushes for a game some weeks away. Home field, rest and locked seeds don't go stale."""
    f = fade(weeks_ahead)
    return {k: v * f if k in STRENGTH else v for k, v in push.items()}


def wind_cost(mph):
    """Points the wind is expected to take off the total. No forecast (None) means no change."""
    return WIND * max((mph or 0) - CALM, 0) / 10


class ScoreModel:
    """Expected margin and total points. The margin comes straight from the win chance, so the two always agree."""

    def fit(self, history, backtest):
        """backtest: games predicted by models that had not seen them, with their `prob`."""
        z = logit(backtest.prob.values)
        self.points = float(z @ backtest.margin.values / (z @ z))   # points per unit of log-odds
        h = history[history.season > history.season.max() - TOTAL_SEASONS]
        X = h[[f"both_{c}" for c in TOTAL_COLS]].values.astype(float)
        self.mean, self.sd = X.mean(0), X.std(0)
        A = np.c_[np.ones(len(X)), (X - self.mean) / self.sd]
        self.w = np.linalg.solve(A.T @ A + np.diag([0] + [100.0] * len(TOTAL_COLS)), A.T @ h.total.values)
        return self

    def total(self, both, trim=1.0):
        """both: rows of the two teams' ratings added together. trim: how much of the gap from average to believe."""
        return self.w[0] + trim * ((np.asarray(both, float) - self.mean) / self.sd @ self.w[1:])

    def predict(self, push, both, trim=1.0, wind=None):
        """The margin (home minus away) and a whole-number score that agrees with the pick."""
        margin = self.points * sum(push.values())
        total = float(self.total([both[c] for c in TOTAL_COLS], trim)) - wind_cost(wind)
        fav = round((total + abs(margin)) / 2)
        dog = min(round((total - abs(margin)) / 2), fav - 1)     # never print a tie
        home, away = (fav, dog) if margin >= 0 else (dog, fav)
        return {"margin": float(margin), "home_score": int(home), "away_score": int(away)}


def both(home, away):
    return {c: home[c] + away[c] for c in TOTAL_COLS}
