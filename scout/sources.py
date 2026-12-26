"""Download the scouting data: NFL play-by-play, advanced stats, contracts and college stats. All free."""
import io
import urllib.error

import pandas as pd

from engine import data as base

DIR = base.CACHE.parent / "scout"
CFB = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download"
CFB_ROSTER = "https://raw.githubusercontent.com/sportsdataverse/cfbfastR-data/main/rosters/parquet/cfb_rosters_{y}.parquet"
CFB_SCHEDULE = CFB + "/espn_cfb_schedules/cfb_schedule_{y}.parquet"
PROD = ["receiving_epa", "targets", "rushing_epa", "carries", "passing_epa", "attempts", "def_sacks", "def_qb_hits",
        "def_interceptions", "def_pass_defended", "def_tackles_for_loss", "def_tackles_solo"]
PBP = ["game_id", "season_type", "week", "posteam", "defteam", "play_type", "qb_dropback", "rush_attempt", "qb_kneel", "qb_spike", "qb_scramble",
       "epa", "qb_epa", "success", "cpoe", "yards_gained", "complete_pass", "pass_attempt", "passer_player_id", "rusher_player_id", "receiver_player_id",
       "solo_tackle_1_player_id", "solo_tackle_2_player_id", "assist_tackle_1_player_id", "assist_tackle_2_player_id",
       "assist_tackle_3_player_id", "assist_tackle_4_player_id", "tackle_with_assist_1_player_id", "tackle_with_assist_2_player_id"]


def _pq(url):
    import urllib.request
    path = url if url.startswith("http") else f"{base.BASE}/{url}"
    if path.startswith(base.BASE):
        raw = base._download(path[len(base.BASE) + 1:])
    else:
        with urllib.request.urlopen(urllib.request.Request(path, headers={"User-Agent": "nfl-predictor"}), timeout=180) as r:
            raw = r.read()
    return pd.read_parquet(io.BytesIO(raw))


def _save(name, df):
    df.to_parquet(DIR / f"{name}.parquet", index=False)


def deals(raw):
    """Every contract each player has signed, with its type (UFA = signed on the open market)."""
    rows = [(r.gsis_id, h["team"], h["contract_type"], h["year_signed"], h["yrs"], h["apy"])
            for r in raw.drop_duplicates("gsis_id").itertuples() if r.contract_history is not None for h in r.contract_history]
    d = pd.DataFrame(rows, columns=["gsis_id", "team", "type", "year", "yrs", "apy"]).dropna(subset=["year", "apy"])
    d = d[d.type.isin(["UFA", "SFA", "Extension", "Franchise", "Transition", "Other", "RFA"])]
    return d.assign(year=d.year.astype(int))


def cap_hits(raw):
    """One row per player and year for current contracts: cap hit, what a team would still owe if it cut him,
    and the part that stays behind if it trades him (bonus_left)."""
    rows = []
    for r in raw[raw.is_active].itertuples():
        if r.season_history is None:
            continue
        h = [x for x in r.season_history if str(x["year"]).isdigit()]
        n = lambda x, k: float(x.get(k) or 0)
        used = any(n(x, "option_bonus") for x in h if int(x["year"]) <= base.board_season())  # an option bonus already paid
        for x in h:
            y = int(x["year"])
            if y >= base.board_season():
                left = sum(n(z, "prorated_bonus") + (n(z, "option_bonus") if used else 0) for z in h if int(z["year"]) >= y)
                rows.append((r.gsis_id, r.player, r.position, x["team"], y, n(x, "cap_number"), left + n(x, "guaranteed_salary"), n(x, "cash_paid"), int(r.year_signed), left))
    return pd.DataFrame(rows, columns=["gsis_id", "player", "position", "team", "year", "cap", "dead", "cash", "signed", "bonus_left"])


def refresh(season=None, log=print):
    season = season or base.board_season()
    DIR.mkdir(parents=True, exist_ok=True)
    for y in range(2012, season + 1):  # season totals, used to estimate what players are worth
        f = DIR / f"prod_{y}.parquet"
        if f.exists() and y < season:
            continue
        log(f"Downloading player totals {y}")
        d = base._csv(f"stats_player/stats_player_week_{y}.csv")
        if y == season:
            w = d[d.season_type == "REG"]
            _save("ball", w.assign(ball=w.def_interceptions.fillna(0) + w.def_pass_defended.fillna(0))[["player_id", "team", "week", "ball"]])
        d = d[d.season_type == "REG"].groupby("player_id")[PROD].sum().reset_index().rename(columns={"player_id": "gsis_id"})
        _save(f"prod_{y}", d.assign(season=y))
    log("Downloading play-by-play")
    p = _pq(f"pbp/play_by_play_{season}.parquet")
    _save("pen", p[(p.season_type == "REG") & p.penalty_player_id.notna()][["week", "penalty_team", "penalty_player_id", "penalty_type"]])
    p = p[PBP]
    _save("pbp", p[(p.season_type == "REG") & p.epa.notna() & ((p.qb_dropback == 1) | (p.rush_attempt == 1)) & (p.qb_kneel != 1) & (p.qb_spike != 1)])
    log("Downloading pressure, coverage, contact and separation stats")
    for k in ("def", "pass", "rush", "rec"):
        d = _pq(f"pfr_advstats/advstats_week_{k}_{season}.parquet")
        _save(f"pfr_{k}", d[d.game_type == "REG"])
    for k in ("receiving", "rushing"):
        d = _pq(f"nextgen_stats/ngs_{k}.parquet")
        _save(f"ngs_{k}", d[(d.season == season) & (d.week == 0) & (d.season_type == "REG")])
    log("Downloading contracts and trades")
    raw = _pq("contracts/historical_contracts.parquet").dropna(subset=["gsis_id"])
    _save("deals", deals(raw))
    _save("cap_hits", cap_hits(raw))
    t = base._csv("trades/trades.csv")
    _save("trades", t[["trade_id", "season", "gave", "received", "pfr_id"]])
    g = base._csv("schedules/games.csv")
    _save("coaches", g[g.home_score.notna()][["season", "week", "game_type", "home_team", "away_team", "home_score", "away_score", "home_coach", "away_coach", "location"]])
    d = base._csv("draft_picks/draft_picks.csv")
    _save("draft", d[["season", "round", "pick", "team", "position", "gsis_id", "w_av"]])
    c = raw.dropna(subset=["apy_cap_pct"])
    paid = lambda h: max([int(r["year"]) for r in h if str(r["year"]).isdigit() and (r.get("cash_paid") or 0) > 0] or [0]) if h is not None else 0
    c["end"] = [paid(h) if a else 0 for h, a in zip(c.season_history, c.is_active)]  # void years pay nothing, so they don't count
    # On a free-agent deal the stated years are the contract; leftover bonus payments can run past it.
    kind = c.contract_history.map(lambda h: h[-1]["contract_type"] if h is not None and len(h) else "")
    done = c.year_signed + c.years - 1
    short = kind.isin(["UFA", "SFA"]) & (c.end > done) & (done >= season)
    c.loc[short, "end"] = done[short]
    _save("contracts", c[["gsis_id", "player", "position", "is_active", "year_signed", "years", "apy", "apy_cap_pct", "end"]])
    pl = base._csv("players/players.csv")
    _save("players", pl[["gsis_id", "display_name", "birth_date", "pff_position", "position", "rookie_season", "draft_pick", "college_name", "pfr_id", "latest_team"]]
          .dropna(subset=["gsis_id"]).drop_duplicates("gsis_id"))
    log("Downloading college stats")
    for tag, name in (("espn_cfb_player_box", "player_box"), ("espn_cfb_adv_player_usage", "adv_player_usage"), ("espn_cfb_adv_passing", "adv_passing")):
        try:
            d = _pq(f"{CFB}/{tag}/{name}_{season}.parquet")
            _save(f"cfb_{name}", d.drop(columns=[c for c in d.columns if "spread" in c]))
        except urllib.error.HTTPError as e:
            log(f"  {name}: not available ({e.code})")
    _save("cfb_schedule", _pq(CFB_SCHEDULE.format(y=season)))
    _save("cfb_roster", _pq(CFB_ROSTER.format(y=season)).drop(columns=["recruit_ids"]))


def load(name, season=None):
    """This season's table, or an earlier season's from the history folder (see scout/history.py)."""
    if season and season != base.board_season():
        return pd.read_parquet(DIR.parent / "history" / f"{name}_{season}.parquet")
    return pd.read_parquet(DIR / f"{name}.parquet")


def production():
    return pd.concat([pd.read_parquet(f) for f in sorted(DIR.glob("prod_*.parquet"))], ignore_index=True)
