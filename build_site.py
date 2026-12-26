"""Refresh everything and write the website's data: python build_site.py

The site is the `site` folder. Any free static host can serve it as it is.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).parent


def trim(x, n=3):
    if isinstance(x, float):
        return round(x, n)
    if isinstance(x, dict):
        return {k: trim(v, n) for k, v in x.items()}
    return [trim(v, n) for v in x] if isinstance(x, list) else x


def write():
    read = lambda f: json.loads((ROOT / "output" / f).read_text(encoding="utf-8"))
    d, m, s = read("latest.json"), read("model.json"), read("scouting.json")
    for t in d["teams"].values():
        t["regulars"] = [r for r in t["regulars"] if r["off"] + r["def"] > .02]
    d["weights"] = dict(zip(m["features"], m["coef"]))
    d.pop("results")
    (ROOT / "site" / "data").mkdir(parents=True, exist_ok=True)
    out = trim(d, 4)
    out["weights"] = d["weights"]
    (ROOT / "site" / "data" / "forecast.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    (ROOT / "site" / "data" / "scouting.json").write_text(json.dumps(s, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--offline", action="store_true", help="use the data already downloaded")
    a = ap.parse_args()
    import update
    from scout import build, sources
    update.run(download=not a.offline)
    if not a.offline:
        sources.refresh()
    build.run()
    write()
    if not a.offline:
        from backtests import outside_check   # after the forecast is written, so a betting line can't touch it
        try:
            outside_check.run()
        except Exception as e:                # the site works without it
            outside_check.clear()
            print(f"Betting favorite check skipped: {e}")
    print("Site data written to site/data")
