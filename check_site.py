"""Look over freshly built numbers before they are saved: python check_site.py

A file that fails is put back to the last saved copy, so a bad download can't
reach the site. Exits with an error, which turns the run red on GitHub.
"""
import json
import subprocess
from pathlib import Path

DATA = Path(__file__).parent / "site" / "data"
BETTING = ("moneyline", "spread", "total_line", "_odds")   # not "odds" alone: the title odds are ours


def keys(x):
    if isinstance(x, dict):
        for k, v in x.items():
            yield str(k)
            yield from keys(v)
    elif isinstance(x, list):
        for v in x:
            yield from keys(v)


def forecast(d):
    """Everything wrong with a forecast, in words. An empty list means it's fine."""
    T, P = d["teams"].values(), d["predictions"]
    total = lambda k: sum(t[k] for t in T)
    tests = {
        "there are not 32 teams": len(T) == 32,
        "a win chance is not between 1% and 99%": all(.01 <= p[k] <= .99 for p in P for k in ("home_prob", "extra_prob")),
        "a game is listed twice": len({p["game_id"] for p in P}) == len(P),
        "every game has nearly the same chance": len(P) < 8 or max(p["home_prob"] for p in P) - min(p["home_prob"] for p in P) > .1,
        "title odds don't add up to one champion": abs(total("champion") - 1) < .02,
        "playoff odds don't add up to 14 teams": abs(total("playoffs") - 14) < .05,
        "a record has more than 17 games": all(sum(t["record"]) <= 17 for t in T),
        "the model did worse than always picking the home team": d["accuracy"]["all"]["accuracy"] > d["accuracy"]["home_always"],
        "betting data got in": not any(b in k.lower() for k in keys(d) for b in BETTING),
    }
    return [name for name, ok in tests.items() if not ok]


def scouting(d):
    """Everything wrong with the free agent, draft and cap data."""
    F, O = d["free_agents"], d["order"]
    prices = [p["real"] for p in F if p["real"] is not None]
    tests = {
        "there are not 32 teams": len(d["teams"]) == 32 and len(d["gms"]) == 32 and len(d["room"]["teams"]) == 32,
        "a position is missing its rankings": all(len({t[p]["rank"] for t in d["teams"].values()}) >= 30 for p in d["positions"]),
        "a free agent is listed twice": len({p["id"] for p in F}) == len(F),
        "a price is below zero or above $100M a year": all(0 <= x < 100 for x in prices),
        "most free agents have no price": len(prices) >= .8 * len(F),
        "the draft order is not 32 picks in the first round": len([o for o in O if o["round"] == 1]) in (30, 31, 32),
        "a pick number is used twice": len({o["pick"] for o in O}) == len(O),
        "a prospect rank is used twice": len({p["rank"] for p in d["prospects"]}) == len(d["prospects"]),
    }
    return [name for name, ok in tests.items() if not ok]


def main():
    bad = []
    for check in (forecast, scouting):
        f = DATA / f"{check.__name__}.json"
        try:
            wrong = check(json.loads(f.read_text(encoding="utf-8")))
        except Exception as e:  # a missing field is a failure too
            wrong = [f"it couldn't be checked ({type(e).__name__}: {e})"]
        if wrong:
            subprocess.run(["git", "checkout", "--", str(f)], cwd=DATA, check=True)
            bad.append(f"{f.name}: {'; '.join(wrong)}. Went back to the last saved copy.")
    if bad:
        subprocess.run(["git", "checkout", "--", "extras.json"], cwd=DATA)  # built from both, so it goes back too
        raise SystemExit("\n".join(bad))
    print("Site data looks right")


if __name__ == "__main__":
    main()
