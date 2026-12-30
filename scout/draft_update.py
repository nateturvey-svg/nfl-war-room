"""Refresh the draft boards, declarations, traded picks and official draft order: python -m scout.draft_update

Reads public pages and rewrites the files in data/boards. Every source is checked before it replaces
anything, so if a page is down or changes its layout, the last good copy stays and status.json says so.
"""
import argparse
import csv
import html
import json
import re
import time
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

from bs4 import BeautifulSoup

from engine import data as base

from .college import norm

DIR = base.CACHE.parent / "boards"
ESPN = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/{y}/draft"
WIKI = "https://en.wikipedia.org/w/api.php?action=parse&page={y}_NFL_draft&prop=wikitext&format=json&formatversion=2"
KEEP = 300  # players kept per board
POS = {"QB": "QB", "RB": "RB", "HB": "RB", "FB": "RB", "WR": "WR", "WRS": "WR", "TE": "TE", "OT": "OT", "T": "OT", "IOL": "IOL", "OG": "IOL", "G": "IOL", "OC": "IOL", "C": "IOL",
       "OL": "IOL", "DT": "DT", "NT": "DT", "DL": "DT", "IDL": "DT", "DL1T": "DT", "DL3T": "DT", "DL5T": "DT", "EDGE": "EDGE", "ED": "EDGE", "DE": "EDGE", "OLB": "EDGE",
       "LB": "LB", "ILB": "LB", "MLB": "LB", "CB": "CB", "CBN": "CB", "DB": "CB", "S": "S", "FS": "S", "SS": "S", "SAF": "S"}
TEAM = {"Arizona": "ARI", "Atlanta": "ATL", "Baltimore": "BAL", "Buffalo": "BUF", "Carolina": "CAR", "Chicago": "CHI", "Cincinnati": "CIN", "Cleveland": "CLE", "Dallas": "DAL",
        "Denver": "DEN", "Detroit": "DET", "Green Bay": "GB", "Houston": "HOU", "Indianapolis": "IND", "Jacksonville": "JAX", "Kansas City": "KC", "LA Rams": "LA", "LA Chargers": "LAC",
        "Las Vegas": "LV", "Miami": "MIA", "Minnesota": "MIN", "New England": "NE", "New Orleans": "NO", "NY Giants": "NYG", "NY Jets": "NYJ", "Philadelphia": "PHI",
        "Pittsburgh": "PIT", "San Francisco": "SF", "Seattle": "SEA", "Tampa Bay": "TB", "Tennessee": "TEN", "Washington": "WAS"}
ORD = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7}
NICK = [{"zeke", "ezekiel"}, {"bill", "will"}, {"bob", "rob"}]
FULL = {{"LA": "Los Angeles", "NY": "New York"}.get(k[:2], "") + k[2:] if k[:3] in ("LA ", "NY ") else k: v for k, v in TEAM.items()}
FIX = {"LAR": "LA", "WSH": "WAS"}


def get(url, tries=3):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "nfl-predictor"}), timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except OSError as e:
            if n == tries - 1:
                raise
            busy = getattr(e, "code", 0) == 429  # asked to slow down: wait as long as the site says, within reason
            wait = e.headers.get("Retry-After", "") if busy else ""
            time.sleep(min(int(wait) if wait.isdigit() else 30, 90) if busy else 2 * (n + 1))


def _day(text):
    """First date like 'December 24, 2026' or 'Dec 24, 2026' in the text."""
    m = re.search(r"([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})", text)
    return datetime.strptime(" ".join(m.groups()), "%b %d %Y").date().isoformat() if m else None


# ---- boards: each returns ([(name, position, school)], the page's own date or None) ----

def draft_room(year):
    raw = get(f"https://www.thedraftroom.app/{year}-nfl-draft-big-board")
    rows = []
    for r in BeautifulSoup(raw, "lxml").select("tr"):
        who = r.select_one("td.who")
        if who and who.small:
            school = who.small.extract().text  # what is left of the cell is the name, linked or not
            rows.append((who.text, r.select_one("td.pos").text, school))
    m = re.search(r"(?:Last update|Updated):? ([A-Z][a-z]+ \d{1,2}, \d{4})", raw)
    return rows, _day(m[1]) if m else None


def stick_to_the_model(year):
    raw = get("https://sticktothemodel.com/draft/prospect-overview/big-board")
    s = BeautifulSoup(raw, "lxml")
    if str(year) not in s.title.text:
        raise ValueError(f"page is not about {year}")
    rows = sorted((int(b["data-rank"]), b["data-name"], b["data-pos"], b["data-school"]) for b in s.select("tr[data-rank] button[data-watch]") if b.get("data-rank", "").isdigit())
    m = re.search(r'updated <time datetime="(\d{4}-\d\d-\d\d)"', raw)
    return [r[1:] for r in rows], m[1] if m else None


def drafttek(year):
    rows = []
    for page in (1, 2):
        s = BeautifulSoup(get(f"https://www.drafttek.com/{year}-NFL-Draft-Big-Board/Top-NFL-Draft-Prospects-{year}-Page-{page}.asp"), "lxml")
        for r in s.select("tr"):
            c = [x.get_text(" ", strip=True) for x in r.find_all("td", recursive=False)]
            if len(c) >= 8 and c[0].isdigit():
                rows.append((int(c[0]), c[2], c[4], c[3]))
    return [r[1:] for r in sorted(rows)], None


def espn(year):
    ids = [x["$ref"] for x in json.loads(get(ESPN.format(y=year) + "/athletes?limit=1000"))["items"]]
    with ThreadPoolExecutor(6) as pool:
        people = [json.loads(x) for x in pool.map(lambda u: get(u.replace("http:", "https:")), ids)]
        colleges = sorted({p["college"]["$ref"] for p in people if "college" in p})
        school = dict(zip(colleges, (json.loads(x)["name"] for x in pool.map(lambda u: get(u.replace("http:", "https:")), colleges))))
    rows = []
    for p in people:
        rank = next((a["value"] for a in p.get("attributes", []) if a["name"] == "overall"), 0)
        if rank and "college" in p and "position" in p:
            rows.append((rank, p["displayName"], p["position"]["abbreviation"], school[p["college"]["$ref"]]))
    return [r[1:] for r in sorted(rows)], None


BOARDS = {"the_draft_room": (draft_room, "The Draft Room, consensus of public boards and mocks"), "stick_to_the_model": (stick_to_the_model, "Stick to the Model, consensus of public boards"),
          "drafttek": (drafttek, "DraftTek's own board"), "espn": (espn, "ESPN scouts' board")}


def read_board(f):
    text = f.read_text(encoding="utf-8")
    names = [x.strip() for x in re.split(r"[;\n]", "\n".join(x for x in text.splitlines() if not x.startswith("#"))) if x.strip()]
    m = re.search(r"\d{4}-\d\d-\d\d", text.splitlines()[0])
    return names, m[0] if m else None


def clean(rows):
    out, seen = [], set()
    for name, pos, school in rows:
        name, school, pos = (re.sub(r"[;|]", "", re.sub(r"\s+", " ", html.unescape(x))).strip() for x in (name, school, pos))
        if name and pos.upper() in POS and norm(name) not in seen:
            seen.add(norm(name))
            out.append((name, POS[pos.upper()], school))
    return out[:KEEP]


def check_board(rows, old):
    """Refuse a page that no longer looks like the board it was."""
    if len(rows) < 75:
        raise ValueError(f"only {len(rows)} players found")
    if len(Counter(p for _, p, _ in rows[:75])) < 7:
        raise ValueError("positions look wrong")
    if old:
        now, top = {norm(r[0]) for r in rows}, [norm(x.split("|")[0]) for x in old[:50]]
        same = sum(x in now for x in top)
        if same < .6 * len(top):
            raise ValueError(f"only {same} of its last top {len(top)} are still listed")


def same_names(boards):
    """Give a player one spelling: Cam and Cameron, or Tae and Brauntae, at the same school and position are one person."""
    alike = lambda a, b: a[:1] == b[:1] or a.endswith(b) or b.endswith(a) or {a, b} in NICK
    first, seen = {}, set()
    for rows in boards.values():
        for i, (n, p, s) in enumerate(rows):
            if norm(n) not in seen:
                bare = re.sub(r"\s+(Jr\.?|Sr\.?|II|III|IV|V)$", "", n)
                key = (norm(bare.split()[-1]), norm(s), p)
                hit = [x for x in first.get(key, []) if alike(norm(x.split()[0]), norm(n.split()[0])) and norm(x) not in {norm(r[0]) for r in rows}]
                if len(hit) == 1:
                    rows[i] = (hit[0], p, s)
                    continue
                first.setdefault(key, []).append(n)
                seen.add(norm(n))
    return boards


def update_boards(year, today, status):
    d = DIR / str(year)
    d.mkdir(parents=True, exist_ok=True)
    good, dates = {}, {}
    for key, (read, label) in BOARDS.items():
        f = d / f"{key}.txt"
        old, old_day = read_board(f) if f.exists() else ([], None)
        try:
            rows, day = read(year)
            rows = clean(rows)
            check_board(rows, old)
            good[key], dates[key] = rows, day
            status.append({"name": label, "updated": day, "ok": True, "note": f"{len(rows)} players", "key": key})
        except Exception as e:  # one broken page must not stop the others
            status.append({"name": label, "updated": old_day, "ok": False, "note": f"Kept the last good copy: {e}" if old else f"Not available: {e}", "key": key})
    for key, rows in same_names(good).items():
        f = d / f"{key}.txt"
        old, old_day = read_board(f) if f.exists() else ([], None)
        lines = ["|".join(r) for r in rows]
        # A page without a date counts as updated on the day its ranking last changed.
        day = dates[key] or (old_day if old == lines else today)
        next(s for s in status if s["key"] == key)["updated"] = day
        f.write_text(f"# {BOARDS[key][1]}, updated {day}\n" + ";".join(lines) + "\n", encoding="utf-8")


# ---- who is in the draft ----

def update_declarations(year, today, status):
    label = "Draftanomics declaration tracker"
    d = DIR / str(year)
    try:
        s = BeautifulSoup(get("https://draftanomics.com/declarations"), "lxml")
        if str(year) not in s.title.text:
            raise ValueError(f"page is not about {year}")
        said = {"declared": [], "returning": []}
        for r in s.select("tr[data-tracker-row]"):
            tags = {x["data-status"] for x in r.select("[data-status]")}
            for k in said:
                if k in tags and not said.keys() <= tags:  # both at once means he changed his mind: leave him alone
                    said[k].append(r.select_one("td a").text.strip())
        for k, names in said.items():
            f = d / f"{k}.txt"
            old = read_board(f)[0] if f.exists() else []
            if len(names) < max(10, .7 * len(old)):
                raise ValueError(f"only {len(names)} {k} players found, {len(old)} before")
        for k, names in said.items():
            words = "declared for the draft" if k == "declared" else "returning to school"
            (d / f"{k}.txt").write_text(f"# Players reported as {words} ({label}, {today})\n" + ";".join(names) + "\n", encoding="utf-8")
        status.append({"name": label, "updated": today, "ok": True, "note": f"{len(said['declared'])} declared, {len(said['returning'])} returning"})
    except Exception as e:
        f = d / "declared.txt"
        status.append({"name": label, "updated": read_board(f)[1] if f.exists() else None, "ok": False, "note": f"Kept the last good copy: {e}"})


# ---- traded picks ----

def parse_trades(text):
    """Wikipedia's 'Trades involving draft picks' section -> rows of round, original, owner, note, condition."""
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    m = re.search(r"\n==\s*Trades involving draft picks\s*==(.*?)(?=\n==[^=])", text, re.S)
    if not m:
        raise ValueError("no trades section")
    body = re.sub(r"<ref[^>]*?/>|<ref.*?</ref>", "", m[1], flags=re.S)
    anchors = {a: line for line in body.splitlines() for a in re.findall(r"\{\{Anchor\|([^}|]+)", line, re.I)}
    path = re.compile(r"'''([^'()]*→[^'()]*?)\s*(?:\((?:PD|D)\))?\.?\s*'''")
    link = lambda s: [(b or a).strip() for a, b in re.findall(r"\[\[([^#\]|][^\]|]*)(?:\|([^\]]*))?\]\]", s)]
    out = []
    for part in re.split(r"\n===\s*Round (?=\d)", body)[1:]:
        rnd, moves = int(part[0]), []
        for item in re.split(r"\n\*(?!\*)", part)[1:]:
            head = path.search(item)
            if not head:
                raise ValueError(f"could not read a round {rnd} trade: {item[:60]!r}")
            teams = [TEAM[re.sub(r"\{\{.*?\}\}|<[^>]*>|^The ", "", t).strip()] for t in head[1].split("→")]
            full = item + " ".join(anchors.get(a, "") for a in re.findall(r"\[\[#([^\]|]+)", item))
            who = []
            for x in path.split(full)[2::2]:  # who the pick was traded for: prefer the player coming back
                give, _, back = x.partition("in exchange for")
                who += (link(back) or link(give))[:1]
            word = next(k for k, v in ORD.items() if v == rnd)
            says = re.search(r"[^.]*\bwhichever is (earlier|higher|better|later|lower|worse)\b", full)
            moves.append({"teams": teams, "note": f"{who[-1]} trade" if who else "Pick trade", "conditional": bool(re.search(rf"conditional {word}[- ]", full)),
                          "best": says and says[1] in ("earlier", "higher", "better")})
        out += settle(rnd, moves)
    return out


def settle(rnd, moves):
    """Work out who holds each pick. A team that sends the same round twice has sent on a pick it acquired."""
    seen, unique = set(), []
    for m in moves:
        k = (tuple(m["teams"]), m["note"])
        if k not in seen:
            seen.add(k)
            unique.append(m)
    # original team -> its pick; chains (A → B → C) already say which pick moved
    held, extra = {}, []
    for m in sorted(unique, key=lambda m: (len(m["teams"]) == 2, m["conditional"])):  # a firm trade takes a team's own pick first
        a = m["teams"][0]
        if a in held:
            extra.append(m)
        else:
            held[a] = {"owner": m["teams"][-1], "note": m["note"], "condition": "Conditional pick." if m["conditional"] else "", "sent": []}
    for m in extra:
        a, b = m["teams"][0], m["teams"][-1]
        pool = [t for t, h in held.items() if h["owner"] == a]
        nth = {1: "1st", 2: "2nd", 3: "3rd"}.get(rnd, f"{rnd}th")
        why = f"{a} traded away more than one {nth}-round pick, so which one goes where is a best guess."
        if not pool:
            held[a]["condition"] = f"{held[a]['condition']} {a} also owes {b} a {nth}-round pick ({m['note']}).".strip()
            continue
        t = next((t for t in pool if t != b), pool[0])
        held[t]["owner"] = b
        held[t]["note"] = f"{held[t]['note']}, then {m['note']}"
        for x in {a, t}:
            if why not in held[x]["condition"]:
                held[x]["condition"] = f"{held[x]['condition']} {why}".strip()
        if m["conditional"]:
            held[a]["condition"] += f" One of them, to {b}, is conditional ({m['note']})."
    for m in unique:  # "whichever is earlier of its own pick or the one it acquired"
        if m["best"] is not None:
            a, b = m["teams"][0], m["teams"][-1]
            got = [t for t, h in held.items() if h["owner"] == a]
            if not got:
                continue
            keep, take = (a, b) if m["best"] else (b, a)
            words = f"{b} gets the {'better' if m['best'] else 'worse'} of {a}'s own pick and the one {a} got from {got[0]}."
            for t in (a, got[0]):
                held[t] |= {"owner": f"{keep}_OR_{take}", "condition": words}
    return [{"round": rnd, "original": t, "owner": h["owner"], "note": h["note"], "condition": h["condition"], "source": "Wikipedia"} for t, h in held.items() if h["owner"] != t]


def parse_table(text):
    """Wikipedia's pick-by-pick table, which replaces its trade list once the season's order is known."""
    rows = []
    for x in re.split(r"\{\{NFLDraft-row", re.sub(r"<!--.*?-->", "", text, flags=re.S))[1:]:
        f = {k: re.search(rf"\|\s*{k}\s*=\s*([^|{{}}<\n]*)", x) for k in ("round", "picknum", "team", "note")}
        team = next((v for k, v in FULL.items() if f["team"] and f["team"][1].strip().startswith(k)), None)
        if not team or not f["round"]:
            continue
        came = re.match(r"\s*from (?:the )?([A-Z][\w. ]*?)(?= via | and |\s*$|,)", f["note"][1]) if f["note"] else None
        first = TEAM.get(came[1].strip()) if came else team
        if not first:
            raise ValueError(f"unknown team {came[1]!r}")
        num = f["picknum"][1].strip() if f["picknum"] else ""
        rows.append({"round": int(f["round"][1]), "pick": int(num) if num.isdigit() else None, "from": first, "owner": team, "note": f["note"][1].strip() if came else ""})
    if sum(r["pick"] is None for r in rows) <= 3:  # a slip in one row, not an unnumbered table
        for i, r in enumerate(rows):
            r["pick"] = r["pick"] or i + 1
    return rows


def full_order(rows):
    """A complete draft: every pick numbered, every round there, no unknown teams."""
    return len(rows) >= 224 and [r["pick"] for r in rows] == list(range(1, len(rows) + 1)) and {r["round"] for r in rows} == set(range(1, 8)) and {r["from"] for r in rows} <= set(TEAM.values())


def update_trades(year, today, status, wiki):
    label, f = "Traded picks (Wikipedia)", DIR / f"traded_picks_{year}.csv"
    old = list(csv.DictReader(f.open(encoding="utf-8"))) if f.exists() else []
    old_day = json.loads((DIR / "status.json").read_text(encoding="utf-8")).get("trades") if (DIR / "status.json").exists() else None
    try:
        text = wiki()
        rows = parse_trades(text)
        have = {(r["round"], r["original"]) for r in rows}
        rows += [{"round": r["round"], "original": r["from"], "owner": r["owner"], "note": r["note"][:1].upper() + r["note"][1:], "condition": "", "source": "Wikipedia"}
                 for r in parse_table(text) if r["owner"] != r["from"] and (r["round"], r["from"]) not in have]
        rows.sort(key=lambda r: r["round"])
        if len(rows) < max(5, .7 * len(old)):
            raise ValueError(f"only {len(rows)} traded picks found, {len(old)} before")
        with f.open("w", encoding="utf-8", newline="") as h:
            w = csv.DictWriter(h, ["round", "original", "owner", "note", "condition", "source"], lineterminator="\n")
            w.writeheader()
            w.writerows(rows)
        unsure = sum("best guess" in r["condition"] or "also owes" in r["condition"] for r in rows)
        status.append({"name": label, "updated": today, "ok": True, "note": f"{len(rows)} picks in 7 rounds have changed hands. Rounds 5 to 7 are approximate until the official order is out" + (f", {unsure} of them best guesses" if unsure else ""), "key": "trades"})
    except Exception as e:
        status.append({"name": label, "updated": old_day, "ok": False, "note": f"Kept the last good copy: {e}", "key": "trades"})


# ---- the real order, once the league sets it ----

def parse_order(rounds):
    rows = []
    for r in rounds:
        for p in r["picks"]:
            tid = re.search(r"/teams/(\d+)", p["team"]["$ref"])[1]
            came = re.search(r"From (\w+)", p.get("tradeNote") or "")
            own = ESPN_TEAM[tid]
            rows.append({"round": r["number"], "pick": p["overall"], "from": FIX.get(came[1], came[1]) if came else own, "owner": own, "note": p.get("tradeNote") or ""})
    return rows


ESPN_TEAM = dict(zip("22 1 33 2 29 3 4 5 6 7 8 9 34 11 30 12 13 24 14 15 16 17 18 19 20 21 23 25 26 27 10 28".split(),
                     "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LA MIA MIN NE NO NYG NYJ PHI PIT SF SEA TB TEN WAS".split()))


def update_order(year, today, status, wiki):
    label = "Official draft order"
    f = DIR / f"draft_order_{year}.json"
    rows, trouble = [], []
    for name, read in (("ESPN", lambda: parse_order(json.loads(get(ESPN.format(y=year) + "/rounds?limit=10"))["items"])), ("Wikipedia", lambda: parse_table(wiki()))):
        try:
            rows = read()
            if full_order(rows):
                f.write_text(json.dumps(rows, indent=0), encoding="utf-8")
                status.append({"name": f"{label} ({name})", "updated": today, "ok": True, "note": f"{len(rows)} picks, compensatory picks included"})
                return
        except Exception as e:
            trouble.append(f"{name}: {e}")
    kept = "Kept the last good copy" if f.exists() else "Not set yet, so the order is the one if the season ended today (from the season forecast until every team has played 9 games)"
    status.append({"name": label, "updated": None, "ok": not trouble and not f.exists(), "note": "; ".join([kept, *trouble])})


def run(year=None, today=None, log=print):
    year, today, status = year or base.calendar_season() + 1, today or date.today().isoformat(), []
    log(f"Refreshing {year} draft boards")
    update_boards(year, today, status)
    update_declarations(year, today, status)
    page = []

    def wiki():  # one download serves both jobs
        if not page:
            page.append(json.loads(get(WIKI.format(y=year)))["parse"]["wikitext"])
        return page[0]

    update_trades(year, today, status, wiki)
    update_order(year, today, status, wiki)
    trades = next(s["updated"] for s in status if s.get("key") == "trades")
    for s in status:
        s.pop("key", None)
        log(f"  {'ok  ' if s['ok'] else 'FAIL'} {s['name']} ({s['updated']}): {s['note']}")
    (DIR / "status.json").write_text(json.dumps({"updated": today, "trades": trades, "sources": status}, indent=1), encoding="utf-8")
    return status


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--year", type=int)
    a = ap.parse_args()
    raise SystemExit(0 if any(s["ok"] for s in run(a.year)) else 1)
