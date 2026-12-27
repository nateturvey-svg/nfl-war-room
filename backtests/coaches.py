"""Does changing head coaches help, and do experienced hires do better? python -m backtests.coaches

Compares bad teams that changed coaches with equally bad teams that didn't, using every season since 1999.
Results go to data/boards/coach_tests.json, which the head coach section on the site quotes.
"""
import json

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf

from scout import plan
from scout.boards import DIR

BAD = .41          # 7-10 or worse
SLOW_START = .36   # winning 36% or less over a coach's first two years


def table(S):
    """One row per team and season: who opened as coach, how good the team was before, and how the next three years went."""
    ix = S.set_index(["team", "season"])
    rows = []
    for x in S.itertuples():
        if (x.team, x.season - 1) not in ix.index:
            continue
        before = ix.loc[(x.team, x.season - 1)]
        years = [ix.loc[(x.team, x.season + i)] for i in range(3) if (x.team, x.season + i) in ix.index]
        past = S[(S.season < x.season) & (S.coach == x.opened)]
        rows.append({"team": x.team, "season": x.season, "before": before.s, "bad": before.win <= BAD, "new": int(x.opened != before.opened),
                     "experienced": int(len(past) > 0), "next": x.s, "three": np.mean([y.s for y in years]) if len(years) == 3 else np.nan,
                     "playoffs": np.mean([y.playoffs for y in years]) if len(years) == 3 else np.nan})
    return pd.DataFrame(rows)


def gap(d, factor, result):
    """How much `factor` moves `result` for teams that were equally good before, with a 95% range."""
    d = d.dropna(subset=[result])
    m = smf.ols(f"{result} ~ before + {factor}", d).fit(cov_type="HC1")
    low, high = m.conf_int().loc[factor]
    return {"gap": round(float(m.params[factor]), 2), "low": round(float(low), 2), "high": round(float(high), 2), "n": int(m.nobs)}


def slow_starts(S):
    """Coaches who won 36% or less over their first two years: what happened when they were kept or replaced."""
    ix = S.set_index(["team", "season"])
    at = lambda t, y: ix.loc[(t, y)] if (t, y) in ix.index else None
    rows = []
    for x in S.itertuples():
        first, before, after = at(x.team, x.season - 1), at(x.team, x.season - 2), at(x.team, x.season + 1)
        if first is None or before is None or after is None or not (first.opened == first.coach == x.opened == x.coach) or before.coach == x.coach:
            continue
        if (first.win + x.win) / 2 > SLOW_START:
            continue
        years = [y for y in (at(x.team, x.season + i) for i in (1, 2, 3)) if y is not None]
        stayed = 0
        while at(x.team, x.season + stayed + 1) is not None and at(x.team, x.season + stayed + 1).opened == x.coach:
            stayed += 1
        rows.append({"coach": x.coach, "team": x.team, "season": x.season, "kept": after.opened == x.coach, "stayed": stayed,
                     "win": np.mean([y.win for y in years]), "playoffs": max(y.playoffs for y in years)})
    return pd.DataFrame(rows)


def run():
    S = plan.seasons(plan.games())
    last = int(S.season.max()) - 1      # finished seasons only
    S = S[S.season <= last]
    d = table(S)
    bad, hires = d[d.bad], d[d.new == 1]
    slow = slow_starts(S)
    out = {"first": int(S.season.min()), "last": last,
           "change": {k: gap(bad, "new", k) for k in ("next", "three", "playoffs")},
           "experienced": {k: gap(hires, "experienced", k) for k in ("next", "three", "playoffs")},
           "slow": {k: {"n": len(z), "win": round(float(z.win.mean()), 3), "playoffs": int(z.playoffs.sum())} for k, z in (("kept", slow[slow.kept]), ("replaced", slow[~slow.kept]))}}
    kept = slow[slow.kept]
    out["slow"]["kept"] |= {"gone_in_two": int((kept.stayed <= 2).sum())}
    (DIR / "coach_tests.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(out, indent=1))
    print(kept.to_string())


if __name__ == "__main__":
    run()
