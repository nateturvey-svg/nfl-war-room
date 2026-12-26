"""Download and cache NFL data from nflverse (free, updated daily in season).

Betting data is dropped in `_slim_games`, before anything is cached, so no
later step can see a spread, total or moneyline.
"""
import io
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

import pandas as pd

BASE = "https://github.com/nflverse/nflverse-data/releases/download"
CACHE = Path(__file__).resolve().parent.parent / "data" / "cache"
FIRST_SEASON = 2012

# Every code a franchise has used -> its current code.
FRANCHISE = {"OAK": "LV", "SD": "LAC", "STL": "LA", "SL": "LA", "LAR": "LA",
             "ARZ": "ARI", "BLT": "BAL", "CLV": "CLE", "HST": "HOU", "JAC": "JAX"}
BETTING = ("moneyline", "spread", "odds", "total_line")


def calendar_season(today=None):
    today = today or date.today()
    return today.year if (today.month, today.day) >= (5, 8) else today.year - 1  # the old season runs through the draft


def _published(table, today):
    """This year if the season's file is out, otherwise last year, so the site keeps working through the summer."""
    y = calendar_season(today)
    return y if (CACHE / f"{table}_{y}.parquet").exists() else y - 1


def current_season(today=None):
    """The season being predicted: moves on once the new weekly rosters are published."""
    return _published("roster", today)


def board_season(today=None):
    """The season players are graded on: moves on once there are games to grade."""
    return _published("qb", today)


def _download(path, first_bytes=None):
    req = urllib.request.Request(f"{BASE}/{path}", headers={"User-Agent": "nfl-predictor"})
    if first_bytes:
        req.add_header("Range", f"bytes=0-{first_bytes - 1}")
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read(first_bytes) if first_bytes else r.read()
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def _csv(path):
    return pd.read_csv(io.BytesIO(_download(path)), low_memory=False)


def _teams(df, *cols):
    for c in cols:
        df[c] = df[c].replace(FRANCHISE)
    return df


def _slim_games(df):
    df = df.drop(columns=[c for c in df.columns if any(b in c for b in BETTING)])
    keep = ["game_id", "season", "game_type", "week", "gameday", "gametime", "away_team", "away_score",
            "home_team", "home_score", "location", "stadium_id", "stadium", "away_rest", "home_rest",
            "away_qb_id", "home_qb_id", "away_qb_name", "home_qb_name"]
    return _teams(df[keep], "home_team", "away_team")


def _slim_team(df):
    out = df[["season", "week", "team", "opponent_team", "season_type"]].copy()
    out["dropbacks"] = df.attempts + df.sacks_suffered
    out["pass_epa"] = df.passing_epa
    out["carries"] = df.carries
    out["rush_epa"] = df.rushing_epa
    out["giveaways"] = df.passing_interceptions + df.fumbles_lost_total
    return _teams(out, "team", "opponent_team")


def _slim_qb(df):
    df = df[(df.attempts > 0) & (df.position == "QB")]
    out = df[["season", "week", "team", "player_id", "player_display_name"]].copy()
    out["plays"] = df.attempts + df.sacks_suffered + df.carries
    out["epa"] = df.passing_epa.fillna(0) + df.rushing_epa.fillna(0)
    return _teams(out, "team")


def _slim_roster(df):
    keep = ["season", "week", "team", "gsis_id", "pfr_id", "full_name", "position", "status"]
    out = df[keep].dropna(subset=["gsis_id"])
    return _teams(out, "team").drop_duplicates(["week", "team", "gsis_id"], keep="last")


def _slim_snaps(df):
    df = df[(df.offense_snaps.fillna(0) + df.defense_snaps.fillna(0)) > 0]
    keep = ["season", "week", "team", "pfr_player_id", "player", "position", "offense_pct", "defense_pct"]
    return _teams(df[keep].copy(), "team")


def _slim_injuries(df):
    df = df[df.report_status.isin(["Out", "Doubtful", "Questionable"])]
    keep = ["season", "week", "team", "gsis_id", "full_name", "position", "report_status", "report_primary_injury"]
    return _teams(df[keep].dropna(subset=["gsis_id"]), "team").drop_duplicates(["week", "team", "gsis_id"], keep="last")


TABLES = {
    "team": ("stats_team/stats_team_week_{y}.csv", _slim_team),
    "qb": ("stats_player/stats_player_week_{y}.csv", _slim_qb),
    "roster": ("weekly_rosters/roster_weekly_{y}.csv", _slim_roster),
    "snaps": ("snap_counts/snap_counts_{y}.csv", _slim_snaps),
    "injuries": ("injuries/injuries_{y}.csv", _slim_injuries),
}


def _depth_chart(season):
    """The file is ~90 MB, newest snapshot first; the first 2 MB holds today's."""
    raw = _download(f"depth_charts/depth_charts_{season}.csv", first_bytes=2_000_000)
    df = pd.read_csv(io.BytesIO(raw[: raw.rfind(b"\n")]), low_memory=False)
    df = df[(df.dt == df.dt.max()) & (df.pos_abb == "QB")].copy()
    return _teams(df[["dt", "team", "player_name", "gsis_id", "pos_rank"]], "team").sort_values(["team", "pos_rank"])


def refresh(season=None, log=print):
    """Bring the cache up to date. Finished seasons are only downloaded once."""
    season = season or calendar_season()
    CACHE.mkdir(parents=True, exist_ok=True)
    log("Downloading schedule and scores (betting columns removed)")
    _slim_games(_csv("schedules/games.csv")).to_parquet(CACHE / "games.parquet", index=False)
    for y in range(FIRST_SEASON, season + 1):
        for name, (path, slim) in TABLES.items():
            f = CACHE / f"{name}_{y}.parquet"
            # Last season is final by the time this one starts, so only this season is re-read.
            if f.exists() and y < season:
                continue
            log(f"Downloading {name} {y}")
            try:
                slim(_csv(path.format(y=y))).to_parquet(f, index=False)
            except urllib.error.HTTPError as e:
                if e.code == 404 and y == season:
                    log(f"  {name} {y} is not published yet")
                    continue
                raise
    ids = _csv("players/players.csv").dropna(subset=["espn_id", "gsis_id"])
    ids[["espn_id", "gsis_id"]].astype({"espn_id": int}).to_parquet(CACHE / "ids.parquet", index=False)
    log("Downloading current QB depth charts")
    _depth_chart(current_season()).to_parquet(CACHE / "depth_qb.parquet", index=False)


def load():
    """Return {table name: DataFrame} from the cache."""
    out = {"games": pd.read_parquet(CACHE / "games.parquet"),
           "depth": pd.read_parquet(CACHE / "depth_qb.parquet")}
    leaked = [c for c in out["games"].columns if any(b in c for b in BETTING)]
    if leaked:
        raise RuntimeError(f"Betting columns found in the cache: {leaked}")
    for name in TABLES:
        out[name] = pd.concat([pd.read_parquet(f) for f in sorted(CACHE.glob(f"{name}_*.parquet"))], ignore_index=True)
    out["ids"] = pd.read_parquet(CACHE / "ids.parquet").set_index("espn_id").gsis_id.to_dict()   # ESPN player id -> ours
    ids = out["roster"].dropna(subset=["pfr_id"]).drop_duplicates("pfr_id", keep="last").set_index("pfr_id").gsis_id
    out["snaps"]["gsis_id"] = out["snaps"].pfr_player_id.map(ids)
    return out
