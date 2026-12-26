"""NFL Predictor: streamlit run app.py"""
import json
from pathlib import Path

import altair as alt
import numpy as np
import pandas as pd
import streamlit as st

from engine.features import FEATURES, matchup
from engine.gameday import adjust
from engine.model import COLS, WinModel
from engine.season import CONF
from engine.situations import FACTORS

LABELS = {**FEATURES, **FACTORS}

ROOT = Path(__file__).parent
BLUE, ORANGE, GRID = "#257de0", "#f47230", "#8884"
st.set_page_config(page_title="NFL Predictor", page_icon=str(ROOT / "static" / "nfl.png"), layout="wide")


def load():
    f = ROOT / "output" / "latest.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def refresh():
    import update
    with st.status("Updating. This takes about a minute.", expanded=True) as box:
        try:
            update.run(log=st.write)
        except (Exception, SystemExit) as e:
            box.update(label="Update failed. The last good predictions are still shown.", state="error")
            st.write(str(e))
            return
    st.rerun()


def pct(p):
    return "<1%" if 0 < p < .005 else ">99%" if .995 < p < 1 else f"{p:.0%}"


def bars(df, value, label, fmt, tooltip, title=None, height=28, color=None):
    """Ranked horizontal bars with the value printed at the end of each."""
    y = alt.Y(f"{label}:N", sort=None, title=None, axis=alt.Axis(labelLimit=260, labelOverlap=False, ticks=False, domain=False))
    base = alt.Chart(df).encode(y=y, tooltip=tooltip)
    bar = base.mark_bar(size=14, cornerRadiusEnd=4, color=BLUE).encode(
        x=alt.X(f"{value}:Q", title=title, axis=alt.Axis(format=fmt, gridColor=GRID, domain=False, tickCount=5)),
        **({"color": color} if color is not None else {}))
    return (bar + base.mark_text(align="left", dx=5, color="gray").encode(x=f"{value}:Q", text=alt.Text(f"{value}:Q", format=fmt))
            ).properties(height=height * len(df) + 40)


def push_chart(push, home, away):
    """Which factors favor which side, in points of win probability from an even game."""
    total = sum(push.values())
    p = 1 / (1 + np.exp(-total))
    scale = 100 * (p - .5) / total if abs(total) > 1e-9 else 25
    df = pd.DataFrame([{"Factor": LABELS[k][0], "Meaning": LABELS[k][1], "Points": v * scale,
                        "Favors": home if v > 0 else away} for k, v in push.items()])
    df = df[df.Points.abs() >= .05]
    df = df.reindex(df.Points.abs().sort_values(ascending=False).index)
    df["Size"] = df.Points.abs().map("{:.1f}".format)
    return alt.Chart(df).mark_bar(size=14, cornerRadiusEnd=4).encode(
        y=alt.Y("Factor:N", sort=None, title=None, axis=alt.Axis(labelLimit=220, labelOverlap=False, ticks=False, domain=False)),
        x=alt.X("Points:Q", title=f"Points of win probability (left: {away}, right: {home})",
                axis=alt.Axis(gridColor=GRID, domain=False, tickCount=6, labelExpr="abs(datum.value)")),
        color=alt.Color("Favors:N", scale=alt.Scale(domain=[home, away], range=[BLUE, ORANGE]), legend=alt.Legend(orient="top", title="Favors")),
        tooltip=["Factor", "Favors", alt.Tooltip("Size", title="Points"), "Meaning"]).properties(height=28 * len(df) + 70)


data = load()
left, right = st.columns([4, 1], vertical_alignment="center")
left.title("NFL Predictor")
if right.button("Update now", type="primary", help="Download the latest scores, rosters and injuries, then retrain"):
    refresh()
if data is None:
    st.info("No predictions yet. Press Update now.")
    st.stop()

T = data["teams"]
name = lambda t: T[t]["name"]
rec = lambda t: "-".join(str(x) for x in T[t]["record"][: 3 if T[t]["record"][2] else 2])
when = pd.Timestamp(data["updated"]).tz_convert("America/New_York")
left.caption(f"{data['season']} season, week {data['week']}. Updated {when:%b %d, %I:%M %p} Eastern. No betting data is used.")

extras = st.toggle("Include recent form and fatigue", help="Adds the last 3 games, head-to-head, byes, travel, time zones and games abroad. "
                   "In testing this did not make predictions more accurate. See the Tested ideas tab.")
if extras:
    st.caption("Showing the version with form and fatigue on the Games and Playoffs tabs. The other tabs use the standard model.")
    data["finals"] = data["extra_finals"]
    for p in data["predictions"]:
        p["home_prob"], p["push"] = p["extra_prob"], p["extra_push"]
    for d in T.values():
        d["champion_standard"] = d["champion"]
        d.update(d["extra"])

week_tab, odds_tab, lab_tab, why_tab, idea_tab, roster_tab, how_tab = st.tabs(
    ["Games", "Playoffs and Super Bowl", "Matchup lab", "What wins games", "Tested ideas", "Rosters", "How it works"])

with week_tab:
    preds = data["predictions"]
    weeks = sorted({p["week"] for p in preds})
    if not weeks:
        st.info("No scheduled games are left to predict.")
    else:
        w = st.selectbox("Week", weeks, format_func=lambda x: f"Week {x}")
        if w == data["week"] and not extras:
            st.caption("Before kickoff, open Set lineups and enter who is really playing. Inactive lists come out 90 minutes before each game.")
        weights = dict(zip(COLS, WinModel.load(ROOT / "output" / "model.json").coef))
        for p in [p for p in preds if p["week"] == w]:
            hp, push = p["home_prob"], p["push"]
            with st.container(border=True):
                a, b = st.columns([3, 2], vertical_alignment="center")
                a.markdown(f"**{name(p['away'])}** ({rec(p['away'])}) at **{name(p['home'])}** ({rec(p['home'])})")
                a.caption(f"{pd.Timestamp(p['date']):%a %b %d}, {p['time'] or 'time TBD'} ET. QBs: {p['away_qb']} and {p['home_qb']}"
                          + "".join(f". {name(t)} may rest starters" for t in p.get("locked", [])))
                if p["week"] == data["week"] and not extras:
                    with st.expander("Set lineups"):
                        on = st.toggle("Use the lineups below", key=f"on{p['game_id']}")
                        lineups = {}
                        for col, side in zip(st.columns(2), ("away", "home")):
                            team = T[p[side]]
                            qbs = list(team["qbs"])
                            qb = col.selectbox(f"{p[side]} quarterback", qbs, index=qbs.index(p[f"{side}_qb"]) if p[f"{side}_qb"] in qbs else 0, key=f"qb{side}{p['game_id']}")
                            regs = {r["id"]: r for r in team["regulars"] if r["on_team"] and r["pos"] != "QB" and max(r["off"], r["def"]) >= .15}
                            ids = sorted(regs, key=lambda i: -max(regs[i]["off"], regs[i]["def"]))
                            out = col.multiselect(f"{p[side]} players out", ids, default=[i for i in ids if regs[i]["out"]], key=f"out{side}{p['game_id']}",
                                                  format_func=lambda i, regs=regs: f"{regs[i]['name']} ({regs[i]['pos']}, {max(regs[i]['off'], regs[i]['def']):.0%} of snaps)")
                            lineups[side] = (qb, set(out) | {r["id"] for r in team["regulars"] if r["out"] and r["id"] not in regs})
                        if on:
                            push = adjust(p, weights, lineups, T)
                            hp = float(1 / (1 + np.exp(-sum(push.values()))))
                            st.caption(f"{name(p['home'])}: {p['home_prob']:.1%} before, {hp:.1%} with these lineups. Super Bowl odds don't change until the next update.")
                fav, fp = (p["home"], hp) if hp >= .5 else (p["away"], 1 - hp)
                b.markdown(f"**{name(fav)} {fp:.0%}**")
                b.progress(fp)
                with st.expander("Why?"):
                    st.altair_chart(push_chart(push, p["home"], p["away"]), width="stretch")
    if data["results"] and not extras:
        s = data["accuracy"]["this_season"]
        with st.expander(f"Track record this season: {s['accuracy']:.0%} of {s['games']} games called right"):
            st.caption("Each game was predicted using only earlier games, by a model trained on earlier seasons.")
            r = pd.DataFrame(data["results"]).iloc[::-1]
            r["Pick"] = np.where(r.home_prob >= .5, r.home, r.away)
            r["Chance"] = np.maximum(r.home_prob, 1 - r.home_prob).map("{:.0%}".format)
            r["Won"] = np.where(r.margin > 0, r.home, r.away)
            r["Right"] = r.Pick == r.Won
            r["Game"] = r.away + " at " + r.home
            st.dataframe(r[["week", "Game", "Pick", "Chance", "Won", "Right"]].rename(columns={"week": "Week"}), hide_index=True, width="stretch")

with odds_tab:
    odds = pd.DataFrame([{"Team": d["name"], "Conference": CONF[t],
                          "Record": rec(t), "Average wins": d["wins"], "Playoffs": d["playoffs"], "Division": d["division"],
                          "Top seed": d["seed1"], "Reach Super Bowl": d["super_bowl"], "Win Super Bowl": d["champion"]} for t, d in T.items()])
    odds = odds.sort_values(["Win Super Bowl", "Playoffs", "Average wins"], ascending=False)
    a, b = st.columns([3, 2])
    with a:
        st.subheader("Chance to win the Super Bowl")
        st.altair_chart(bars(odds[odds["Win Super Bowl"] >= .005].head(14), "Win Super Bowl", "Team", ".0%",
                             ["Team", "Record", alt.Tooltip("Win Super Bowl:Q", format=".1%"), alt.Tooltip("Playoffs:Q", format=".0%")]), width="stretch")
    with b:
        st.subheader("Most likely Super Bowls")
        st.dataframe(pd.DataFrame([{"AFC": name(f["afc"]), "NFC": name(f["nfc"]), "Chance": pct(f["prob"])} for f in data["finals"][:8]]), hide_index=True, width="stretch")
        st.caption(f"From playing out the rest of the season {data['sims']:,} times with the NFL's tiebreakers and reseeding.")
    st.subheader("Playoff race")
    conf = st.radio("Conference", ["AFC", "NFC"], horizontal=True, label_visibility="collapsed")
    show = odds[odds.Conference == conf].drop(columns="Conference").sort_values(["Playoffs", "Average wins"], ascending=False)
    for c in ["Playoffs", "Division", "Top seed", "Reach Super Bowl", "Win Super Bowl"]:
        show[c] = show[c] * 100
    st.dataframe(show, hide_index=True, width="stretch", height=600, column_config={
        "Average wins": st.column_config.NumberColumn(format="%.1f"),
        **{c: st.column_config.NumberColumn(format="%.1f%%") for c in ["Playoffs", "Division", "Top seed", "Reach Super Bowl", "Win Super Bowl"]}})
    snaps = sorted((ROOT / "output").glob(f"{data['season']}_week*.json"))
    if len(snaps) > 1 and not extras:
        st.subheader("How Super Bowl odds have moved")
        top = [t for t, _ in sorted(T.items(), key=lambda k: -k[1]["champion"])[:3]]
        rows = [{"Week": d["week"], "Team": name(t), "Chance": d["teams"][t]["champion"]} for d in (json.loads(f.read_text(encoding="utf-8")) for f in snaps) for t in top]
        st.altair_chart(alt.Chart(pd.DataFrame(rows)).mark_line(point=alt.OverlayMarkDef(size=64), strokeWidth=2).encode(
            x=alt.X("Week:O"), y=alt.Y("Chance:Q", axis=alt.Axis(format=".0%", gridColor=GRID), title=None),
            color=alt.Color("Team:N", scale=alt.Scale(domain=[name(t) for t in top], range=[BLUE, ORANGE, "#00b894"]), legend=alt.Legend(orient="top")),
            tooltip=["Team", "Week", alt.Tooltip("Chance:Q", format=".1%")]), width="stretch")

with lab_tab:
    st.caption("Pick any two teams, change who starts at quarterback, and see how the prediction moves.")
    order = sorted(T, key=name)
    best = sorted(T, key=lambda t: -T[t]["champion"])
    sides = []
    for col, label, default in zip(st.columns(2), ["Home team", "Away team"], [best[0], best[1]]):
        t = col.selectbox(label, order, index=order.index(default), format_func=name)
        qbs = list(T[t]["qbs"])
        q = col.selectbox("Starting quarterback", qbs, index=qbs.index(T[t]["qb"]) if T[t]["qb"] in qbs else 0, key=f"{label}{t}")
        sides.append((t, {**T[t]["features"], "qb_change": T[t]["qbs"][q] - T[t]["usual_qb_rating"]} if q else T[t]["features"]))
    neutral = st.toggle("Neutral site, like the Super Bowl", value=True)
    (h, fh), (a, fa) = sides
    if h == a:
        st.info("Choose two different teams.")
    else:
        win = WinModel.load(ROOT / "output" / "model.json")
        x = matchup(fh, fa, neutral=neutral)
        p = float(win.prob([[x[c] for c in COLS]])[0])
        m1, m2 = st.columns(2)
        m1.metric(name(h), f"{p:.0%}")
        m2.metric(name(a), f"{1 - p:.0%}")
        st.altair_chart(push_chart(win.explain(x), h, a), width="stretch")

with why_tab:
    f = pd.DataFrame(data["factors"])
    st.subheader("How much weight each factor carries")
    f["Share"] = f.share / 100
    st.altair_chart(bars(f, "Share", "label", ".0%", [alt.Tooltip("label", title="Factor"), alt.Tooltip("meaning", title="Measures"),
                                                       alt.Tooltip("edge_pts:Q", title="Points from a typical edge", format=".1f")]), width="stretch")
    st.markdown("**What a typical edge is worth.** Between two otherwise even teams, having a typical advantage in one factor moves the win chance from 50% by this many points. "
                "If the range includes zero, the data can't show that the factor helps once the others are counted.")
    st.dataframe(pd.DataFrame({"Factor": f.label, "What it measures": f.meaning, "Points": f.edge_pts.round(1),
                               "Likely range": [f"{lo:.1f} to {hi:.1f}" for lo, hi in zip(f.low, f.high)],
                               "Clear effect": np.where((f.low > 0) | (f.high < 0), "Yes", "Not proven")}), hide_index=True, width="stretch", height=425)
    st.info("Overall strength is built from results, so it already contains much of what defense and turnovers do. "
            "A low weight there means little extra information, not that defense doesn't matter.")

with idea_tab:
    st.subheader("Do recent form and fatigue improve the predictions?")
    f = ROOT / "output" / "experiments.json"
    if not f.exists():
        st.info("Run python experiments.py to fill in this page.")
    else:
        e = pd.DataFrame(json.loads(f.read_text(encoding="utf-8")))
        e["low_gain"], e["high_gain"] = e.gain - e.margin, e.gain + e.margin
        st.markdown(f"Each idea was added to the standard model and tested on {int(e.games[0]):,} games since 2018, always predicting a season from earlier seasons only. "
                    "Dots right of zero mean better predictions. A line that crosses zero means the change could be luck.")
        y = alt.Y("test:N", sort=None, title=None, axis=alt.Axis(labelLimit=260, labelOverlap=False, ticks=False, domain=False))
        base = alt.Chart(e).encode(y=y, tooltip=[alt.Tooltip("test", title="Idea"), alt.Tooltip("gain:Q", format="+.2f", title="Improvement")])
        rng = base.mark_rule(strokeWidth=2, color=BLUE).encode(x=alt.X("low_gain:Q", title="Improvement in prediction error (thousandths of log loss)", axis=alt.Axis(gridColor=GRID, domain=False)), x2="high_gain:Q")
        zero = alt.Chart(pd.DataFrame({"x": [0]})).mark_rule(color="gray").encode(x="x:Q")
        st.altair_chart((zero + rng + base.mark_circle(size=90, color=BLUE, opacity=1).encode(x="gain:Q")).properties(height=28 * len(e) + 50), width="stretch")
        st.dataframe(pd.DataFrame({"Idea": e.test, "Accuracy before": (e.accuracy_before * 100).map("{:.1f}%".format), "Accuracy after": (e.accuracy_after * 100).map("{:.1f}%".format),
                                   "Average change to a game's win chance": e.avg_shift.map("{:.1f} pts".format), "Biggest change": e.max_shift.map("{:.1f} pts".format)}),
                     hide_index=True, width="stretch", height=527)
        st.markdown("""
**More ideas tested.** Success rate, explosive plays, special teams, garbage-time filtering, early downs, injuries split by position, new coaches, learning from score margins, tree-based models and blends. None gave a clear gain.

**The one that made it in.** Teams with their playoff seed locked up won 7 of 21 games from 2018 to 2025 when the model expected 59%. It is now one of the standard factors.""")
        st.caption("For scale: shuffling the overall strength rating makes predictions worse by about 27 on the same scale.")

        g = ROOT / "output" / "ideas_by_season.json"
        if g.exists():
            st.subheader("Player quality, game-day news and preseason ratings")
            st.markdown("""
Share of games picked correctly each season. Every season uses only what was known at the time.
- **Player quality:** each player's expected pay, learned from contracts signed in earlier years, plus draft position, snaps and production.
- **Game-day news:** the real inactive lists. This one is now part of the model.
- **Preseason:** a starting rating built from last year's strength and this year's opening roster, instead of last year's strength alone.""")
            rows = pd.DataFrame(json.loads(g.read_text())["rows"]).drop(columns="QB guessed").rename(columns={"season": "Season", "games": "Games"})
            rows["Season"] = rows.Season.replace({"all": "All"})
            for c in rows.columns.difference(["Season", "Games"]):
                rows[c] = (100 * rows[c] / rows.Games).map("{:.1f}%".format)
            st.dataframe(rows, hide_index=True, width="stretch", height=387)
            st.caption("Tested December 25, 2026. One game is worth about 0.35 points in a season, so differences of a point or two are normal luck.")

with roster_tab:
    st.caption("Regulars (30% or more of recent snaps) who are out, questionable or gone, from the latest roster and injury report.")
    t = st.selectbox("Team", sorted(T, key=name), format_func=name)
    d = T[t]
    a, b, c = st.columns(3)
    a.metric("Projected starter", d["qb"])
    b.metric("Usual offense available", f"{d['avail_off']:.0%}")
    c.metric("Usual defense available", f"{d['avail_def']:.0%}")
    if d["missing"]:
        m = pd.DataFrame(d["missing"])
        m["usual_snaps"] = m.usual_snaps.map("{:.0%}".format)
        st.dataframe(m.rename(columns={"player": "Player", "position": "Position", "usual_snaps": "Usual snaps", "status": "Status", "injury": "Injury"}), hide_index=True, width="stretch")
    else:
        st.success("No regulars are missing.")

with how_tab:
    s = data["accuracy"]["all"]
    st.markdown(f"""
### The short version
The model is a scorecard. For each game it measures the gap between the two teams on {len(COLS)} factors, multiplies each gap by a weight, and adds them up. The total becomes a win probability. Nobody picks the weights. They are whatever best explains {data['training_games']:,} real games since 2016.

### Step by step
1. **Collect.** Scores, play-by-play totals, snap counts, weekly rosters, injury reports and depth charts come from nflverse. Betting columns are deleted on arrival.
2. **Rate every team.** Games are replayed in order. After each one, both teams' ratings move, and recent games count more: a game's influence halves every 14 games.
3. **Adjust for this week.** The projected starter is compared with the quarterbacks who produced the team's recent numbers, and each unit is docked for regulars who are missing. A player listed as questionable counts as 69% likely to play, which is how often they have.
4. **Weigh and add.** This is logistic regression, the standard tool for turning evidence into a probability.
5. **Play out the season.** Every remaining game is decided by a weighted coin flip, {data['sims']:,} times over. A team's Super Bowl chance is the share of those seasons it wins.

### Can you trust it?
Every test predicts a season using only earlier seasons. Since 2022 it picked **{s['accuracy']:.0%}** of {s['games']:,} games correctly. Always picking the home team gets {data['accuracy']['home_always']:.0%}. The chart checks its confidence: when it says 70%, that team should win about 70% of the time, so dots should sit near the line.

These tests know who really started at quarterback. When the starter has to be guessed from the week before, accuracy drops by about half a point, so it pays to update on game day.
""")
    cal = pd.DataFrame(data["calibration"])
    axis = lambda t: dict(title=t, scale=alt.Scale(domain=[.5, .95], zero=False, nice=False), axis=alt.Axis(format=".0%", gridColor=GRID, tickCount=5))
    dots = alt.Chart(cal).mark_circle(size=110, color=BLUE, opacity=1).encode(
        x=alt.X("said:Q", **axis("Model's confidence in the favorite")), y=alt.Y("happened:Q", **axis("How often the favorite won")),
        tooltip=[alt.Tooltip("said:Q", format=".0%", title="Model said"), alt.Tooltip("happened:Q", format=".0%", title="Actually won"), alt.Tooltip("games:Q", title="Games")])
    line = alt.Chart(pd.DataFrame({"x": [.5, .95], "y": [.5, .95]})).mark_line(color="gray", strokeWidth=1).encode(x=alt.X("x:Q", **axis("Model's confidence in the favorite")), y=alt.Y("y:Q", **axis("How often the favorite won")))
    st.altair_chart((line + dots).properties(height=340), width="content")
    st.markdown("""
### What it doesn't know
- Weather and coaching changes.
- Whether a coach will really rest his starters. It only knows when a playoff seed is locked, and only once the week before has finished.
- Travel and hot streaks, unless you switch them on at the top. They didn't improve accuracy in testing.
- How good a missing player is. Losing an All-Pro and losing an average starter with the same snaps count the same, except at quarterback. Grading players by quality was tested and didn't help.
- When injured players return. Players on injured reserve are treated as out for the season; "Out" and "Doubtful" apply to this week only.
- Its ratings could be wrong. The simulations treat team strength as known, so the favorites' Super Bowl odds may run high.
""")
