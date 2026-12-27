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
    (ROOT / "site" / "data" / name).write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")


def forecast(download):
    from engine import forecast
    d = forecast.run(download=download)
    for t in d["teams"].values():
        t["regulars"] = [r for r in t["regulars"] if r["off"] + r["def"] > .02]
    publish("forecast.json", trim(d, 4) | {"weights": d["weights"]})


def scouting(download):
    from scout import build, sources
    if download:
        sources.refresh()
    publish("scouting.json", build.run())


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
    if not (a.offline or a.forecast):
        from engine import list_check
        try:
            list_check.run()
        except Exception as e:                # only a check on past games
            print(f"::warning::Game-day lists not checked: {type(e).__name__}: {e}")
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
