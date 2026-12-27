"""What the model would have said in any past week: python -m backtests.rewind   (a few minutes, no downloads)

Replays every finished season since 2020, the first with today's 14-team playoffs. Each week uses only what
was known before its first game: a model trained on earlier seasons, ratings from games already played, last
week's roster and last week's quarterback. The two sizes that shape the title odds also come from earlier
seasons only. Results go to site/data/rewind.json, for the bottom of the Track record page. Run it again once a season is over.
"""
import json
from multiprocessing import Pool
from pathlib import Path

from engine import data, features, outlook
from engine.season import last_week

from . import win_model

OUT = Path(__file__).resolve().parent.parent / "site" / "data" / "rewind.json"
FIRST = 2020
SIMS = 4000
win_model.SIMS = SIMS
ODDS = ("playoffs", "champion")


def finished(games):
    """Seasons with a Super Bowl winner."""
    g = games[(games.game_type == "SB") & games.home_score.notna() & (games.season >= FIRST)]
    return {int(x.season): x.home_team if x.home_score > x.away_score else x.away_team for x in g.itertuples()}


def picks(d, season):
    """Week -> games as [away, home, home win chance, home margin of victory]."""
    now = d[(d.season == season) & (d.ahead == 0)]
    chance = outlook.sigmoid(now.gap + now.fixed)
    out = {}
    for g, p in zip(now.itertuples(), chance):
        out.setdefault(int(g.made), []).append([g.away, g.home, round(float(p), 3), int(g.margin)])
    return out


def ending(games, season):
    """Team -> [wins, losses, ties, made the playoffs]."""
    g = games[games.season == season]
    reg = g[g.game_type == "REG"]
    made = set(g[g.game_type.isin(["WC", "DIV"])][["home_team", "away_team"]].values.ravel())
    out = {}
    for x in reg[reg.home_score.notna()].itertuples():
        m = x.home_score - x.away_score
        for t, s in ((x.home_team, m), (x.away_team, -m)):
            out.setdefault(t, [0, 0, 0, int(t in made)])[0 if s > 0 else 1 if s < 0 else 2] += 1
    return out


def run():
    tables = data.load()
    history, _ = features.build_history(tables)
    snaps, d = win_model.freeze(tables, history)
    games = tables["games"]
    champs = finished(games)
    jobs = []
    for s in champs:
        fade = win_model.fit_fade(d[d.season < s])
        wobble = win_model.fit_wobble(d[d.season < s], fade)
        print(s, "fade", round(fade, 3), "wobble", round(wobble, 2))
        jobs += [(games[games.season == s], (s, w), snaps[s, w], fade, wobble) for w in range(1, last_week(s) + 1)]
    out = {str(s): {"champion": c, "end": ending(games, s), "weeks": {w: {"games": g} for w, g in picks(d, s).items()}} for s, c in champs.items()}
    with Pool() as pool:
        for s, w, table in pool.imap_unordered(win_model.replay, jobs):
            out[str(s)]["weeks"][w]["odds"] = {t: [round(x[k], 3) for k in ODDS] for t, x in sorted(table.items())}
    OUT.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    return out


if __name__ == "__main__":
    for season, x in run().items():
        L = [g for w in x["weeks"].values() for g in w["games"] if g[3]]
        print(season, len(L), "games,", round(sum((g[2] >= .5) == (g[3] > 0) for g in L) / len(L), 3), "right")
