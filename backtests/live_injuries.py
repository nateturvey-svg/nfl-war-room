"""Should an injury during a game move the live win chance? python -m backtests.live_injuries   (about a minute)

Run backtests.live_model first. Every game since 2018 is replayed with only what each play's description had said so
far: who threw last, and which regulars were hurt and not mentioned since. The chance before kickoff is redone with the
pregame model's own weights for quarterback and player availability, then fed to a live model trained on earlier seasons.
Results go to data/boards/live_injury_tests.json.
"""
import json
import re
from multiprocessing import Pool

import backtests.live_model as live   # first: it keeps each process to one thread
import numpy as np
import pandas as pd

from engine import data, features, model

OUT = live.ROOT / "boards" / "live_injury_tests.json"
NAME = r"([A-Z]{2,3})-(?:\d+-)?([A-Z][A-Za-z]{0,3}\.\s?[A-Z][A-Za-z'\-]+)"
HURT, BACK = re.compile(NAME + r"(?: (?:Jr|Sr|II|III|IV)\b\.?)? was injured"), re.compile(NAME + " has returned")
FRANCHISE = data.FRANCHISE
WHERE = ["game_id", "posteam", "qtr", "game_seconds_remaining", "yardline_100", "score_differential", "ydstogo"]
WAIT = 600   # seconds of game time a player must miss before it counts; most who are hurt come back sooner, often unannounced
# weights for a new quarterback, for everyone hurt, and for everyone hurt who has missed WAIT
TRIES = {"none": (0, 0, 0), "quarterback": (1, 0, 0), "others at once": (0, 1, 0), "others after a wait": (0, 0, 1), "used": (1, 0, 1)}


def key(name):
    first, last = name.split(".", 1) if "." in name[:4] else (name.split(" ", 1) + [""])[:2]
    return first.lower(), re.sub(r"[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv)\b", "", last.lower()))


class Before(features.Ratings):
    """Ratings that remember, for every game, what was known before kickoff about its quarterbacks and regulars."""
    kept = {}

    def update(self, g):
        if g.season >= live.TEST[0]:
            for t, starter in ((g.home_team, g.home_qb_id), (g.away_team, g.away_qb_id)):
                week = (g.season, g.week, t)
                on, use = self.on_team.get(week), self.usual_snaps(t)
                off, dfn = sum(v[2] for v in use.values() if v[1] != "QB") or 1, sum(v[3] for v in use.values()) or 1
                threw = {p for p, *_ in self.qb_rows.get(week, [])}
                self.kept[g.game_id, t] = {
                    "starter": starter, "rating": {q: self.qb_rating(q) for q in threw | {starter}},
                    "regulars": [(key(v[0]), 0 if v[1] == "QB" else v[2] / off, v[3] / dfn) for p, v in use.items() if on is None or p in on]}
        super().update(g)


def before_games(tables):
    plain, features.Ratings = features.Ratings, Before
    try:
        return features.build_history(tables)[0], Before.kept
    finally:
        features.Ratings = plain


def words(y):
    """Play descriptions, kept apart from the live model's own columns."""
    f = live.HISTORY / f"words_{y}.parquet"
    if not f.exists() or y == live.TEST[-1]:
        raw = live.HISTORY / f"raw_{y}.parquet"
        raw.write_bytes(data._download(f"pbp/play_by_play_{y}.parquet"))
        pd.read_parquet(raw, columns=[*WHERE, "passer_id", "desc"]).to_parquet(f, index=False)
        raw.unlink()
    return pd.read_parquet(f)


def follow(plays, kept):
    """For each play, how far each team is from its pregame lineup: quarterback rating, offense and defense lost."""
    rows, game = [], None
    now = lambda t: FRANCHISE.get(t, t)
    for gid, team, passer, desc, left in plays[["game_id", "posteam", "passer_id", "desc", "game_seconds_remaining"]].itertuples(index=False):
        if gid != game:
            game, away, home = gid, *(now(t) for t in gid.split("_")[2:])
            info = {t: kept[gid, t] for t in (home, away)}
            qb, out = {t: info[t]["starter"] for t in info}, {}
        q = [info[t]["rating"][qb[t]] - info[t]["rating"][info[t]["starter"]] for t in (home, away)]
        lost = [sum((1 if t == home else -1) * p[i] for (t, _), (_, p, at) in out.items() if at - left >= wait) for wait in (0, WAIT) for i in (1, 2)]
        rows.append([q[0] - q[1], *lost, len(out), qb[home] != info[home]["starter"] or qb[away] != info[away]["starter"]])
        team = now(team)
        if team in info and passer in info[team]["rating"]:   # quarterbacks only, so trick plays don't count
            qb[team] = passer
        if not isinstance(desc, str):
            continue
        said = desc.split("was injured")[0]
        for k, (name, *_) in list(out.items()):
            if re.search(rf"(?<![A-Za-z]){re.escape(name)}(?![A-Za-z])", said):
                del out[k]
        for t, name in HURT.findall(desc):
            first, last = key(name)
            p = next((p for p in info.get(now(t), {"regulars": []})["regulars"] if p[0][1] == last and p[0][0].startswith(first)), None)
            if p:
                out[now(t), p[0]] = (name, p, left)
        for t, name in BACK.findall(desc):
            for k in [k for k, v in out.items() if k[0] == now(t) and v[0] == name]:
                del out[k]
    return rows


def season(y):
    q = PLAYS[PLAYS.qtr <= 4]
    m, b, w = live.fit(q[q.season < y]), CHANGED[CHANGED.season == y].copy(), WEIGHTS[y]
    for name, (a, c, later) in TRIES.items():
        push = a * w["qb_change"] * b.dq - w["avail_off"] * (c * b.off + later * b.off_wait) - w["avail_def"] * (c * b.dfn + later * b.dfn_wait)
        x = b[live.COLS].assign(pre=b.pre + push * b.side)
        b[name] = np.where(live.can_kneel(b), live.KNEEL, live.predict(m, x))
    return b


def gain(b):
    """Thousandths of log loss per game against doing nothing. Positive is better."""
    each = pd.DataFrame({k: live.loss(b.won, b[k]) for k in TRIES}).groupby(b.game_id).mean()
    d = each.sub(each["none"], axis=0).mul(-1000)
    return {"games": len(d), **{k: {"gain": float(d[k].mean()), "se": float(d[k].std() / len(d) ** .5)} for k in TRIES if k != "none"}}


def main():
    global PLAYS, CHANGED, WEIGHTS
    history, kept = before_games(data.load())
    WEIGHTS = {y: dict(zip(model.COLS, model.train(history[history.season < y]).coef)) for y in live.TEST}
    PLAYS = live.load()
    said = pd.concat([words(y) for y in live.TEST], ignore_index=True)
    said = said[said.game_id.isin(PLAYS.game_id) & said.game_id.isin({g for g, _ in kept})]
    said[["dq", "off", "dfn", "off_wait", "dfn_wait", "hurt", "new_qb"]] = follow(said, kept)
    said["posteam"] = said.posteam.replace(FRANCHISE)
    CHANGED = PLAYS[(PLAYS.season >= live.TEST[0]) & (PLAYS.qtr <= 4)].reset_index().merge(said.drop_duplicates(WHERE, keep="last"), on=WHERE)
    CHANGED = CHANGED[(CHANGED.hurt > 0) | CHANGED.new_qb.astype(bool)]
    with Pool(4) as pool:
        b = pd.concat(pool.map(season, live.TEST, chunksize=1))
    moved = (b["used"] - b["none"]).abs()
    r = {"all": gain(b), "new quarterback": gain(b[b.new_qb.astype(bool)]), "2018-2021": gain(b[b.season < 2022]), "since 2022": gain(b[b.season >= 2022]),
         "points_moved": {"typical": float(100 * moved.mean()), "new_quarterback": float(100 * moved[b.new_qb.astype(bool)].mean())}}
    page = json.loads(live.OUT.read_text(encoding="utf-8"))   # the short version, for the Track record page
    page["injuries"] = {**{k: {"games": r[k]["games"], **r[k]["used"]} for k in ("all", "new quarterback")}, "moved": r["points_moved"]}
    live.OUT.write_text(json.dumps(page, separators=(",", ":")), encoding="utf-8")
    OUT.write_text(json.dumps(r, indent=1), encoding="utf-8")
    print(json.dumps(r, indent=1))


if __name__ == "__main__":
    main()
