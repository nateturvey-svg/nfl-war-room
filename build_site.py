"""Refresh everything and write the website's data: python build_site.py

The site is the `site` folder. Any free static host can serve it as it is.
"""
import argparse
import json
import traceback
from pathlib import Path

ROOT = Path(__file__).parent


def trim(x, n=3):
    if isinstance(x, float):
        return round(x, n)
    if isinstance(x, dict):
        return {k: trim(v, n) for k, v in x.items()}
    return [trim(v, n) for v in x] if isinstance(x, list) else x


def publish(name, data):
    (ROOT / "site" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "site" / "data" / name).write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")


def read(name):
    return json.loads((ROOT / "output" / name).read_text(encoding="utf-8"))


def write_forecast():
    d, m = read("latest.json"), read("model.json")
    for t in d["teams"].values():
        t["regulars"] = [r for r in t["regulars"] if r["off"] + r["def"] > .02]
    d.pop("results")
    publish("forecast.json", trim(d, 4) | {"weights": dict(zip(m["features"], m["coef"]))})


def write_scouting():
    publish("scouting.json", read("scouting.json"))


def forecast(download):
    import update
    update.run(download=download)
    write_forecast()


def scouting(download):
    from scout import build, sources
    if download:
        sources.refresh()
    build.run()
    write_scouting()


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--offline", action="store_true", help="use the data already downloaded")
    ap.add_argument("--forecast", action="store_true", help="game day: only the predictions and season odds")
    a = ap.parse_args()
    failed = []
    for step in (forecast,) if a.forecast else (forecast, scouting):  # a problem with one still lets the other update
        try:
            step(not a.offline)
        except Exception:
            traceback.print_exc()
            failed.append(step.__name__)
    if not a.offline and "forecast" not in failed:
        from backtests import outside_check   # after the forecast is written, so a betting line can't touch it
        try:
            outside_check.run()
        except Exception as e:                # the site works without it
            outside_check.clear()
            print(f"Betting favorite check skipped: {e}")
    if not failed:
        try:
            from scout import extras
            extras.run()                      # what-ifs, scorecard and weekly changes; needs both files
        except Exception:
            traceback.print_exc()
            failed.append("extras")
    if failed:
        raise SystemExit(f"Not updated: {' and '.join(failed)}. The last good copy stays.")
    print("Site data written to site/data")
