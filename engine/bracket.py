"""One playoff bracket, filled in: real results where there are some, and the favorite everywhere else.

Before the regular season ends, the field is the one that follows if every favorite wins from here.
The page redraws the same bracket in the browser (site/features/playoffs.js) so it can follow live
scores, and tests/test_features.js checks the two agree.
"""
import pandas as pd

from .season import Standings


class First:
    """Stands in for the coin flip at the end of the tiebreakers, so the same results always give the same field."""

    @staticmethod
    def integers(n):
        return 0


def fill(games, week_prob, playoff_prob):
    """games: this season's schedule. week_prob: {game_id: P(home wins)} for every scheduled game not yet played.
    playoff_prob(home, away, neutral, home_bye, round): the chance in a matchup that isn't scheduled yet."""
    results, known, booked = [], {}, {}
    for g in games.itertuples():
        over = not pd.isna(g.home_score)
        if g.game_type == "REG":
            home = (.5 if g.home_score == g.away_score else float(g.home_score > g.away_score)) if over else float(week_prob[g.game_id] >= .5)
            results.append((g.home_team, g.away_team, home))
        elif over:
            known[g.home_team, g.away_team] = g.home_team if g.home_score > g.away_score else g.away_team
        else:
            booked[g.home_team, g.away_team] = week_prob[g.game_id]
    st = Standings(results, First)
    seeds = {c: st.seeds(c) for c in ("AFC", "NFC")}
    out = []

    def play(rnd, conf, home, away, neutral=False, bye=False):
        pair = next((k for k in ((home, away), (away, home)) if k in known or k in booked), None)
        if pair:                       # the league decides who is listed as home in a Super Bowl
            home, away = pair
        p = booked[pair] if pair in booked else float(playoff_prob(home, away, neutral, bye, rnd))
        winner = known.get(pair) or (home if p >= .5 else away)
        out.append({"round": rnd, "conf": conf, "home": home, "away": away, "home_prob": p, "winner": winner,
                    "over": pair in known})
        return winner

    champs = []
    for c, s in seeds.items():
        left = sorted([s[0], *(play("WC", c, s[j], s[7 - j]) for j in (1, 2, 3))], key=s.index)
        two = sorted([play("DIV", c, left[0], left[3], bye=True), play("DIV", c, left[1], left[2])], key=s.index)
        champs.append(play("CON", c, *two))
    champion = play("SB", "", *champs, neutral=True)
    reg = games[games.game_type == "REG"]
    return {"set": bool(reg.home_score.notna().all()), "seeds": seeds, "games": out, "champion": champion}
