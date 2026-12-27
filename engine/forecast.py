"""Forecast the season. build_site.py runs this and publishes the result.

Downloads the latest scores, rosters, injuries and depth charts, retrains the
model, predicts the coming games and plays out the season 10,000 times.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import bracket, data, features, inactives, model, outlook, rooting, wind
from .season import NAMES, TEAMS, last_week, simulate

TESTS = Path(__file__).resolve().parent.parent / "data" / "boards" / "win_tests.json"   # written by backtests/win_model.py

LATEST = TESTS.parents[2] / "site" / "data" / "forecast.json"


def winds(todo, download, log):
    """Wind forecasts for the next few days. If the weather service is down, the last published ones stand."""
    if download:
        try:
            return wind.forecast(todo)
        except Exception as e:
            log(f"Wind forecast skipped, keeping the last one: {e}")
    try:
        return {p["game_id"]: p["wind"] for p in json.loads(LATEST.read_text(encoding="utf-8"))["predictions"] if p.get("wind") is not None}
    except (OSError, ValueError, KeyError):
        return {}


def choose_qb(team, listed, available, depth):
    """The schedule's listed starter if he can play, otherwise the next healthy QB on the depth chart."""
    if isinstance(listed, str) and listed in available:
        return listed
    for q in depth.get(team, []):
        if q in available:
            return q
    return listed if isinstance(listed, str) else None


def starters(now, week, espn_qbs, out):
    """team -> (the schedule's listed starter, the real one) where ESPN's order overruled the schedule this week."""
    changed = {}
    for g in now[now.week == week].itertuples():
        for t, listed in ((g.home_team, g.home_qb_id), (g.away_team, g.away_qb_id)):
            first = next((q for q in espn_qbs.get(t, []) if q and q not in out), None)
            if first and first != listed:
                changed[t] = listed, first
    return changed


def run(sims=10_000, download=True, log=print):
    if download:
        data.refresh(log=log)
    tables = data.load()
    log("Rating teams from every game since 2005")
    history, ratings = features.build_history(tables)
    games = tables["games"]
    season = data.current_season()
    if not (games.season == season).any() or not (tables["roster"].season == season).any():
        raise SystemExit(f"The {season} schedule or rosters are not published yet. Try again when the season starts.")
    ratings.start_season(season)
    now = games[games.season == season].sort_values(["gameday", "gametime", "game_id"])
    todo = now[now.home_score.isna()]
    week = int(todo.week.min()) if len(todo) else int(now.week.max())

    log("Training the model and checking it on past seasons")
    win = model.train(history)
    bt = model.backtest(history, range(model.TEST_FROM, season + 1))
    factors = model.importance(history, win, bt)
    # Margins are learned from games the model had not seen; each needs two earlier seasons to train on.
    scores = outlook.ScoreModel().fit(history, model.backtest(history, range(2018, season + 1)))

    # ---- who is available ----
    ros = tables["roster"]
    ros = ros[(ros.season == season)]
    # Teams that are out of the playoffs stop publishing rosters, so use each team's own latest one.
    ros = ros[ros.week == ros.groupby("team").week.transform("max")].sort_values("week").drop_duplicates("gsis_id", keep="last")
    inj = tables["injuries"]
    inj = inj[(inj.season == season) & (inj.week == week)]
    out_now = set(inj[inj.report_status.isin(features.OUT)].gsis_id)
    on_team = {t: set(g.gsis_id) for t, g in ros[ros.status.isin(features.PLAYING)].groupby("team")}
    status = dict(zip(ros.gsis_id, ros.status))
    # If this week's inactive list is already posted, those players are out.
    if ros.week.max() == week:
        out_now |= set(ros[ros.status == "INA"].gsis_id)
    doubt = set(inj[inj.report_status == "Questionable"].gsis_id)
    where = dict(zip(ros.gsis_id, ros.team))
    names = {**dict(zip(tables["qb"].player_id, tables["qb"].player_display_name)), **dict(zip(ros.gsis_id, ros.full_name))}
    injury = {r.gsis_id: (r.report_status, r.report_primary_injury) for r in inj.itertuples()}
    # Inactive lists read from ESPN on game day. Once a team has posted one, everyone else on its roster plays.
    lists = inactives.read(season, week)["teams"]
    for t, x in lists.items():
        out = {tables["ids"].get(p["espn_id"]) for p in x["out"]} - {None}
        unsure = {tables["ids"].get(p["espn_id"]) for p in x.get("unsure", [])}     # maybe last week's names: no news either way
        plays = on_team.get(t, set()) - out - unsure - {i for i in out_now if injury.get(i, ("",))[0] == "Out"}
        out_now = (out_now | out) - plays
        doubt -= plays | out
        injury = {i: v for i, v in injury.items() if i not in plays} | {i: ("Inactive", injury.get(i, ("", ""))[1]) for i in out}
    # ESPN's quarterback order, read with each list, beats the schedule's listed starter.
    espn_qbs = {t: [tables["ids"].get(i) for i in x.get("qbs", [])] for t, x in lists.items()}
    depth = tables["depth"].groupby("team").gsis_id.apply(list).to_dict()
    changed = starters(now, week, espn_qbs, out_now)

    def feats(team, listed, this_week):
        # Out/Doubtful is a one-week tag; injured reserve is treated as out for the season.
        avail = on_team[team] - (out_now if this_week else set())
        if this_week:
            listed = next((q for q in espn_qbs.get(team, []) if q in avail), listed)
        elif team in changed and listed == changed[team][0]:   # next week's listing repeats this week's wrong one
            listed = changed[team][1]
        qb = choose_qb(team, listed, avail, depth)
        chance = {p: features.QUESTIONABLE if this_week and p in doubt else 1.0 for p in avail}
        return ratings.team_features(team, qb, chance), qb

    def softened(x, ahead):
        """Factor pushes and the win chance for a game `ahead` weeks from now."""
        push = outlook.soften(win.explain(x), ahead)
        return push, float(outlook.sigmoid(sum(push.values())))

    # ---- remaining scheduled games ----
    preds, last_qb = [], {}
    breeze = winds(todo, download, log)
    for g in todo.itertuples():
        this_week = g.week == week
        fh, qh = feats(g.home_team, g.home_qb_id, this_week)
        fa, qa = feats(g.away_team, g.away_qb_id, this_week)
        x = features.matchup(fh, fa, g.home_rest, g.away_rest, g.location == "Neutral", ratings.is_locked(g))
        ahead = int(g.week) - week
        push, p = softened(x, ahead)
        both = outlook.both({**fh, **ratings.scoring(g.home_team)}, {**fa, **ratings.scoring(g.away_team)})
        last_qb.setdefault(g.home_team, qh)
        last_qb.setdefault(g.away_team, qa)
        preds.append({"game_id": g.game_id, "week": int(g.week), "type": g.game_type, "date": g.gameday, "time": g.gametime,
                      "home": g.home_team, "away": g.away_team, "home_prob": p, "neutral": g.location == "Neutral",
                      "home_qb": names.get(qh, "Unknown"), "away_qb": names.get(qa, "Unknown"), "push": push,
                      **scores.predict(push, both, outlook.fade(ahead), breeze.get(g.game_id)),
                      "wind": breeze.get(g.game_id), "wind_cost": outlook.wind_cost(breeze.get(g.game_id)),
                      "lineup": {side: {"off": f["avail_off"], "def": f["avail_def"], "qb": ratings.qb_rating(q)}
                                 for side, f, q in (("home", fh, qh), ("away", fa, qa))}, "locked": [t for t, l in zip((g.home_team, g.away_team), ratings.is_locked(g)) if l],
                      "inactives": this_week and g.home_team in lists and g.away_team in lists,
                      "lists": [t for t in (g.home_team, g.away_team) if this_week and t in lists]})
    for g in now[now.home_score.notna()].itertuples():
        last_qb.setdefault(g.home_team, None)
        last_qb.setdefault(g.away_team, None)
    recent = {}
    for g in now[now.home_score.notna()].itertuples():
        recent[g.home_team], recent[g.away_team] = g.home_qb_id, g.away_qb_id

    # ---- season simulation ----
    base = {t: feats(t, last_qb.get(t) or recent.get(t), False) for t in TEAMS}

    ahead = {r: max(last_week(season) + 1 + i - week, 0) for i, r in enumerate(outlook.ROUNDS)}

    def playoff_prob(home, away, neutral, home_bye, rnd):
        x = features.matchup(base[home][0], base[away][0], 14 if home_bye else 7, 7, neutral)
        return softened(x, ahead[rnd])[1]

    log(f"Playing out the rest of the season {sims:,} times")
    runs = {}
    table, finals = simulate(now, {p["game_id"]: p["home_prob"] for p in preds}, playoff_prob, sims, wobble=outlook.WOBBLE, runs=runs)

    cup = bracket.fill(now, {p["game_id"]: p["home_prob"] for p in preds}, playoff_prob)

    # ---- per-team detail ----
    done = now[(now.game_type == "REG") & now.home_score.notna()]
    record = {t: [0, 0, 0] for t in TEAMS}
    for g in done.itertuples():
        d = np.sign(g.home_score - g.away_score)
        record[g.home_team][0 if d > 0 else 1 if d < 0 else 2] += 1
        record[g.away_team][0 if d < 0 else 1 if d > 0 else 2] += 1
    even = {c: float(np.mean([base[t][0][c] for t in TEAMS])) for c in base[TEAMS[0]][0]}
    teams = {}
    for t in TEAMS:
        f, qb = base[t]
        x = features.matchup(f, even, neutral=True)
        mix = ratings.qb_mix[t]
        usual = sum(ratings.qb_rating(q) * w for q, w in mix.items()) / max(sum(mix.values()), 1e-9)
        missing = []
        for pid, (nm, pos, o, d) in ratings.usual_snaps(t).items():
            if max(o, d) < 0.3:
                continue
            tag = injury.get(pid, (None, None))
            if pid in on_team[t] and pid not in out_now:
                if tag[0] != "Questionable":
                    continue
                why = "Questionable"
            elif pid in on_team[t]:
                why = tag[0]
            elif where.get(pid) and where[pid] != t:
                why = f"Now with {where[pid]}"
            else:
                why = {"RES": "Injured reserve", "CUT": "Released", "RET": "Retired"}.get(status.get(pid), "Not on roster")
            missing.append({"player": nm, "position": pos, "usual_snaps": max(o, d), "status": why,
                            "injury": tag[1] if isinstance(tag[1], str) else ""})
        ao, ad = ratings.availability(t, {p: features.QUESTIONABLE if p in doubt else 1.0 for p in on_team[t] - out_now})
        qbs = [q for q in depth.get(t, []) if isinstance(q, str) and q in on_team[t]]
        if qb and qb not in qbs:
            qbs.insert(0, qb)
        teams[t] = {"name": NAMES[t], "record": record[t], "features": f, "vs_average": float(win.prob([[x[c] for c in model.COLS]])[0]),
                    "qb": names.get(qb, "Unknown"), "usual_qb_rating": usual,
                    "qbs": {names.get(q, q): ratings.qb_rating(q) for q in qbs},
                    "regulars": [{"id": pid, "name": nm, "pos": pos, "off": o, "def": d, "on_team": pid in on_team[t], "out": pid in out_now}
                                 for pid, (nm, pos, o, d) in ratings.usual_snaps(t).items()],
                    "avail_off": ao, "avail_def": ad, "missing": sorted(missing, key=lambda m: -m["usual_snaps"]), **table[t]}

    # Everything a browser needs to replay the season the same way (see engine/outlook.py and simulate).
    # `spread` is the wobble in team strength, not a point spread.
    w = dict(zip(model.COLS, win.coef.tolist()))
    sim = {"wobble": outlook.WOBBLE, "amp": outlook.amp(), "home": w["home"], "bye": 7 * w["rest"],
           "fade": {r: outlook.fade(k) for r, k in ahead.items()},
           "strength": {t: float(sum(w[c] * base[t][0][c] for c in outlook.STRENGTH)) for t in TEAMS}}

    mine = bt[bt.season == season]
    results = [{"week": int(r.week), "home": r.home_team, "away": r.away_team, "home_prob": float(r.prob),
                "margin": int(r.margin)} for r in mine.itertuples()]
    bins = bt.assign(fav=np.maximum(bt.prob, 1 - bt.prob), right=(bt.prob > .5) == bt.home_won)
    bins["bucket"] = np.floor(bins.fav * 20) / 20
    calib = [{"said": float(g.fav.mean()), "happened": float(g.right.mean()), "games": len(g)}
             for _, g in bins.groupby("bucket") if len(g) >= 20]
    return {"season": season, "week": week, "updated": datetime.now(timezone.utc).isoformat(timespec="minutes"),
              "sims": sims, "sim": sim, "points_per_logodds": scores.points, "training_games": int((history.margin != 0).sum()), "predictions": preds, "teams": teams, "rooting": rooting.swings(runs, rooting.first_rounders(season)),
              "bracket": cup,
              "finals": [{"afc": a, "nfc": n, "prob": c / sims} for (a, n), c in finals],
              "factors": factors.to_dict("records"), "weights": w, "results": results, "calibration": calib,
              "tests": json.loads(TESTS.read_text(encoding="utf-8")) if TESTS.exists() else None,
              "accuracy": {"all": model.score(bt), "this_season": model.score(mine) if len(mine) else None,
                           "home_always": float(bt.home_won.mean())}}
