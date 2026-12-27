"""Refresh next year's cap numbers, the general managers and ESPN's win rates: python -m scout.league_update

Rewrites data/boards/cap_<year>.json, gms.csv and win_rates_<season>.json from public pages. As in
draft_update, every page is checked before it replaces anything. If one fails, the last good copy stays
and league_status.json says so.
"""
import argparse
import csv
import json
import re
from datetime import date, timedelta

from bs4 import BeautifulSoup

from engine import data as base

from .draft_update import FULL, get
from .gm import CODE, NICK

DIR = base.CACHE.parent / "boards"
OTC = "https://overthecap.com/"
TAGS = {"QB": "QB", "WR": "WR", "OL": "OL", "LB": "LB", "DT": "IDL", "DE": "EDGE", "CB": "CB", "S": "S", "TE": "TE", "RB": "RB"}
OPTIONS = {"QB": "QB", "WR": "WR", "OL": "OL", "DE": "EDGE", "DT": "IDL", "LB": "LB", "CB": "CB", "S": "S", "TE": "TE", "RB": "RB"}
RFA = {"First Round": "First round", "Second Round": "Second round", "Right of First Refusal": "Right of first refusal"}


def money(s):
    """'$38,356,909' or '($4,760,000)' -> $ millions."""
    n = int(re.sub(r"[^\d]", "", s)) / 1e6
    return round(-n if "(" in s or "-" in s else n, 3)


def cells(table):
    return [[c.get_text(" ", strip=True) for c in r(["td", "th"])] for r in table("tr")]


# ---- cap ----

def parse_space(raw, year):
    """Over The Cap's room table for one year -> (cap it assumes, {team: room})."""
    s = BeautifulSoup(raw, "lxml").find(id=f"season-{year}")
    if not s:
        raise ValueError(f"no {year} cap table")
    m = re.search(r"Base Salary Cap:\s*(\$[\d,]+)", s.get_text(" "))
    room = {CODE[r[0]]: money(r[1]) for r in cells(s.table)[1:] if r[0] in CODE}
    if not m or set(room) != set(NICK):
        raise ValueError(f"{len(room)} teams found, cap {'found' if m else 'missing'}")
    top = money(m[1])
    if not 250 < top < 600 or max(map(abs, room.values())) > top:
        raise ValueError(f"numbers look wrong (cap {top})")
    return top, room


def parse_tenders(raw, year):
    """Franchise tag prices and restricted free agent tenders for one year."""
    s = BeautifulSoup(raw, "lxml")
    tags, rfa = {}, {}
    for h in s.find_all("h4"):
        if not h.text.strip().startswith(str(year)):
            continue
        rows = cells(h.find_next("table"))[1:]
        if "Franchise" in h.text:
            tags = {TAGS[r[0]]: round(money(r[1]), 1) for r in rows if r[0] in TAGS}
        else:
            rfa = {RFA[r[0]]: round(money(r[1]), 1) for r in rows if r[0] in RFA}
    if set(tags) != set(TAGS.values()) or len(rfa) != 3 or min(tags.values()) < 5:
        raise ValueError(f"no complete {year} tag prices")
    return tags, rfa


def parse_options(raw):
    """Fifth-year option price by position: basic, playing time, one Pro Bowl, more than one."""
    out = {}
    for r in cells(BeautifulSoup(raw, "lxml").table)[1:]:
        if len(r) >= 9 and "$" in r[5]:
            pos = re.search(r"\((\w+)\)", r[3])
            pos = OPTIONS.get(pos[1] if pos else r[3])
            if pos:
                out.setdefault(pos, [round(money(x), 1) for x in r[5:9]])
    if len(out) < 5 or any(v != sorted(v) for v in out.values()):
        raise ValueError(f"only {len(out)} positions found")
    return out


def move_cap(f, top, after, today):
    """Keep the cap the reporting supports until Over The Cap changes its own number, which means there is news."""
    was = f.get("otc_cap", f["space_cap"])
    if top != was:
        f["cap"] = top
        f["cap_low"], f["cap_high"] = round(top * .98, 1), round(top * 1.02, 1)
        f["cap_note"] = f"Over The Cap now uses ${top:g}M for this cap, changed from ${was:g}M ({today}). The league usually gives a range in late January and the final number just before free agency."
    if after and after != f.get("otc_after", after):
        f["cap_after"] = after
    f["otc_cap"], f["space_cap"], f["otc_after"] = top, top, after or f.get("otc_after")


def update_cap(year, today, status):
    f = DIR / f"cap_{year}.json"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
    d = dict(old) if old else {}

    def part(key, label, work):
        seen = (old or {}).get("checked", {}).get(key) or (old or {}).get("space_date")
        try:
            note = work()
            d.setdefault("checked", {})[key] = today
            status.append({"name": label, "updated": today, "ok": True, "note": note})
        except Exception as e:
            status.append({"name": label, "updated": seen, "ok": False, "note": f"Kept the last good copy: {e}" if old else f"Not available: {e}"})

    def space():
        raw = get(OTC + "salary-cap-space")
        top, room = parse_space(raw, year)
        try:
            after = parse_space(raw, year + 1)[0]
        except ValueError:
            after = None
        if old:
            move_cap(d, top, after, today)
        else:
            d.update(cap=top, cap_low=round(top * .97, 1), cap_high=round(top * 1.03, 1), cap_after=after or round(top * 1.07, 1), otc_cap=top, otc_after=after, space_cap=top,
                     cap_note=f"Over The Cap's early projection. The league usually gives a range in late January {year} and the final number just before free agency.")
        # An empty 'active' tells scout/cap.py to measure later signings from today, not from the old table.
        d.update(space=room, space_date=today, active={})
        return f"Cap ${d['cap']:g}M, room for all 32 teams"

    def tenders():
        d["tags"], d["rfa"] = parse_tenders(get(OTC + "franchise-transition-and-rfa-tenders"), year)
        return "Franchise tag and restricted free agent prices"

    def options():
        d["option"] = {p: [None] * 4 for p in NICK_POS} | (d.get("option") or {}) | parse_options(get(OTC + "fifth-year-option-projections"))
        return "Fifth-year option prices"

    def dates():
        d["dates"] = parse_dates(get("https://operations.nfl.com/calendar-events/nfl-important-dates"), year, d.get("dates"))
        return f"{len(d['dates'])} dates"

    part("space", "Cap room (Over The Cap)", space)
    part("tags", "Tag prices (Over The Cap)", tenders)
    part("options", "Option prices (Over The Cap)", options)
    part("dates", "League calendar (NFL)", dates)
    if not old:  # a new year: fill what isn't published yet from last year's file, grown with the cap
        last = DIR / f"cap_{year - 1}.json"
        if "space" not in d or not last.exists():
            return
        p = json.loads(last.read_text(encoding="utf-8"))
        up = lambda x: None if x is None else round(x * d["cap"] / p["cap"], 1)
        d.setdefault("tags", {k: up(v) for k, v in p["tags"].items()})
        d.setdefault("rfa", {k: up(v) for k, v in p["rfa"].items()})
        d.setdefault("option", {k: [up(x) for x in v] for k, v in p["option"].items()})
        d.setdefault("dates", expected_dates(p["dates"]))
    f.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ---- league calendar ----

# what the league's entry says -> what the site says
CALENDAR = [
    (r"begin signing.{0,80}free agents", "Teams can start re-signing their own {y} free agents to deals that count next year, and players from the {y3} draft class become eligible for extensions"),
    (r"^(?!.*(?:\bearly\b|preliminary|National Championship)).*Special Eligibility", "Deadline for underclassmen to enter the draft"),
    (r"^\W*(Super Bowl [IVXLC]+)", "{0}"),
    (r"^(?!.*deadline).*may designate Franchise", "Franchise and transition tag window opens"),
    (r"deadline.*designate Franchise", "Tag deadline, 4 PM ET"),
    (r"contract negotiations with the certified agents", "Teams can start talking to other teams' free agents"),
    (r"League Year and free agency signing period begin", "New league year, 4 PM ET: free agency and trades open, expiring contracts end, and every team must be under the cap"),
    (r"restricted free agents to sign offer sheets", "Last day for restricted free agents to sign offer sheets"),
    (r"NFL Draft.*?\(([^)]*)\)", "NFL Draft begins in {0}"),
]


def parse_dates(raw, year, old):
    """The dates that matter to a front office, from the league's own calendar. Lines it doesn't cover are kept."""
    s = BeautifulSoup(raw, "lxml")
    if not re.search(rf"MARCH {year}", s.get_text(" ")):
        raise ValueError(f"the league hasn't posted {year} yet")
    found = {}
    for h in s.find_all("h3"):
        m = re.match(r"\s*[A-Z]+DAY\s*•\s*([A-Z]+) (\d{1,2})(?:, (\d{4}))?", h.get_text(" ", strip=True).upper())
        if not m or m[1] not in MONTHS or MONTHS.index(m[1]) > 6 or int(m[3] or year) != year:
            continue
        day = date(year, MONTHS.index(m[1]) + 1, int(m[2])).isoformat()
        text = re.sub(r"\s+", " ", " ".join(x.get_text(" ", strip=True) for x in h.find_next_siblings("p")))
        for i, (rule, words) in enumerate(CALENDAR):
            hit = i not in found and re.search(rule, text, re.I)
            if hit:
                found[i] = [day, words.format(*hit.groups(), y=year, y3=year - 3)]
    if len(found) < 7:
        raise ValueError(f"only {len(found)} of {len(CALENDAR)} dates found")
    same = lambda text: next((i for i, (_, w) in enumerate(CALENDAR) if text.startswith(re.split(r"[{,:]", w)[0] or "Super Bowl")), None)
    rest = [x for x in old or later_dates(year) if same(x[1]) not in found]
    return sorted([*found.values(), *rest])


MONTHS = "JANUARY FEBRUARY MARCH APRIL MAY JUNE JULY AUGUST SEPTEMBER OCTOBER NOVEMBER DECEMBER".split()


def later_dates(year):
    """Deadlines set by the labor agreement that the league's calendar leaves out."""
    return [[f"{year}-05-01", f"Fifth-year option decisions on {year - 3} first-round picks are due around now (exact date not confirmed)"],
            [f"{year}-06-02", f"Cuts made after June 1 push part of the dead money to {year + 1}"],
            [f"{year}-07-15", "Last day for tagged players to sign long-term deals"]]


def expected_dates(last):
    """Until the league posts its calendar: last year's, on the same weekdays, marked as expected."""
    fixed = later_dates(int(last[0][0][:4]) + 1)
    out = []
    for day, text in last:
        if any(text.startswith(x[1][:18]) for x in fixed):
            continue
        text = re.sub(r"\b20\d\d\b", lambda m: str(int(m[0]) + 1), text)
        text = re.sub(r"(Super Bowl) [IVXLC]+", r"\1", re.sub(r" in [A-Z].*", "", text))
        out.append([(date.fromisoformat(day) + timedelta(364)).isoformat(), text + " (expected)"])
    return sorted(out + fixed)


NICK_POS = ("QB", "WR", "OL", "TE", "EDGE", "IDL", "LB", "CB", "S", "RB")


# ---- general managers ----

def parse_gms(text):
    """Wikipedia's table of current general managers -> {team: (name, year hired, month if the source gives one, interim?)}."""
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    m = re.search(r"\n===\s*NFL\s*===(.*?)\n\|\}", text, re.S)
    if not m:
        raise ValueError("no NFL table")
    acting = re.compile(r"\{\{efn\|[^{}]*\b(interim|acting)\b", re.I)
    plain = lambda x: re.sub(r"\s+", " ", re.sub(r"\{\{.*?\}\}|'{2,}|<[^>]*>", " ", re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", x))).strip()
    out = {}
    for row in re.split(r"\n\|-[^\n]*", m[1]):
        when = re.search(r"\|\s*date\s*=\s*([A-Z][a-z]+) (?:\d+, )?(\d{4})", row)
        interim = bool(acting.search(row) or re.search(r"(?i)\((?:interim|acting)\)", row))
        row = re.sub(r"<ref[^>]*?/>|<ref.*?</ref>", "", row, flags=re.S)
        c = [re.sub(r"^\s*(?:align|style|class|scope|data-\w+|rowspan)\s*=[^|\[]*\|", "", x) for x in re.split(r"\n[|!]|\|\|", "\n" + row.strip())[1:]]
        c = [plain(x) for x in c]
        team = next((v for k, v in FULL.items() if c and c[0].startswith(k)), None)
        if team and len(c) >= 3:
            y = re.search(r"(?:19|20)\d\d", c[2])
            y = int(y[0]) if y else None
            month = MONTHS.index(when[1].upper()) + 1 if when and when[1].upper() in MONTHS and int(when[2]) == y else None
            out[team] = (re.sub(r"\s*\((?i:interim|acting)\)", "", c[1]), y, month, interim)
    return out


def merge_gms(rows, now, today):
    """Keep a team's row, notes included, while its general manager is the same person."""
    same = lambda a, b: re.sub(r"[^a-z]", "", a.lower()) == re.sub(r"[^a-z]", "", b.lower())
    y = int(today[:4])
    changed = []
    for r in rows:
        name, hired, month, interim = now[r["team"]]
        if not name or re.match(r"(?i)(vacant|tbd|tba|none|open)\b", name):
            if r["gm"] != "Position open":
                changed.append(f"{r['team']} open")
                r.update(note=f"{r['gm']} is out, so spending habits are league average until a hire", gm="Position open", since=str(y + 1))
            continue
        if same(name, r["gm"]):
            if r["note"].startswith("Interim") and not interim:  # he got the job
                r["note"] = ""
                changed.append(f"{r['team']} {name} no longer interim")
            continue
        hired, month = hired or y, month or (int(today[5:7]) if hired in (None, y) else 1)
        since = hired + (month >= 5)  # from May on, that year's free agency and draft were someone else's work
        note = f"{'Interim since' if interim else 'Hired'} {MONTHS[month - 1].title()} {hired}, replacing {r['gm']}"
        if since > y:
            note += ", so there is no record yet"
        changed.append(f"{r['team']} {name}")
        r.update(gm=name, since=str(since), note=note)
    return changed


def update_gms(today, status):
    f, label = DIR / "gms.csv", "General managers (Wikipedia)"
    rows = list(csv.DictReader(f.open(encoding="utf-8")))
    try:
        now = parse_gms(json.loads(get("https://en.wikipedia.org/w/api.php?action=parse&page=General_manager_(gridiron_football)&prop=wikitext&format=json&formatversion=2"))["parse"]["wikitext"])
        if set(now) != set(NICK):
            raise ValueError(f"{len(now)} teams found")
        changed = merge_gms(rows, now, today)
        if len(changed) > 12:
            raise ValueError(f"{len(changed)} changes at once looks like a broken page")
        with f.open("w", encoding="utf-8", newline="") as h:
            w = csv.DictWriter(h, ["team", "gm", "since", "note"], lineterminator="\n")
            w.writeheader()
            w.writerows(rows)
        status.append({"name": label, "updated": today, "ok": True, "note": "Changed: " + ", ".join(changed) if changed else "No changes"})
    except Exception as e:
        status.append({"name": label, "updated": last_ok(label), "ok": False, "note": f"Kept the last good copy: {e}"})


def last_ok(label):
    f = DIR / "league_status.json"
    if not f.exists():
        return None
    return next((s["updated"] for s in json.loads(f.read_text(encoding="utf-8"))["sources"] if s["name"] == label), None)


# ---- head coaches ----

COACH_PAGE = "https://en.wikipedia.org/wiki/List_of_current_NFL_head_coaches"


def parse_coaches(raw):
    """Wikipedia's table of current head coaches -> {team: {name, since, interim}}. An open job has no name."""
    out = {}
    for table in BeautifulSoup(raw, "lxml").select("table.wikitable"):
        for r in table.find_all("tr"):
            c = [re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", "", x.get_text(" ", strip=True))).strip() for x in r.find_all(["td", "th"])]
            team = next((v for k, v in FULL.items() if c and c[0].startswith(k)), None)
            if not team or len(c) < 4:
                continue
            interim = bool(re.search(r"(?i)\b(interim|acting)\b", r.get_text(" ")))
            name = re.sub(r"\s*\(?\b(?i:interim|acting)\b\)?", "", c[2]).strip(" *†‡")
            year = re.search(r"(?:19|20)\d\d", c[3])
            vacant = not name or re.match(r"(?i)(vacant|tbd|tba|none|open)\b", name)
            out[team] = {"name": None if vacant else name, "since": int(year[0]) if year else None, "interim": interim and not vacant}
    if set(out) != set(NICK):
        raise ValueError(f"{len(out)} teams found")
    return out


def update_coaches(today, status):
    f, label = DIR / "coaches_now.json", "Head coaches (Wikipedia)"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
    try:
        now = parse_coaches(get(COACH_PAGE))
        changed = [t for t in now if old and now[t]["name"] != old["teams"][t]["name"]]
        if len(changed) > 12:
            raise ValueError(f"{len(changed)} changes at once looks like a broken page")
        f.write_text(json.dumps({"updated": today, "teams": now}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        status.append({"name": label, "updated": today, "ok": True, "note": "Changed: " + ", ".join(f"{t} {now[t]['name'] or 'open'}" for t in changed) if changed else "No changes"})
    except Exception as e:
        status.append({"name": label, "updated": old["updated"] if old else None, "ok": False, "note": f"Kept the last good copy: {e}" if old else f"Not available: {e}"})


# ---- ESPN win rates ----

SECTIONS = [(r"pass rush win rate", "pass_rush"), (r"pass block win rate", "pass_block"), (r"run stop win rate", "run_stop"), (r"run block win rate", "run_block")]
CODES = {"WSH": "WAS", "AZ": "ARI"}
STORY = "https://content.core.api.espn.com/v1/sports/news/{id}?enable=inlines"
SEARCH = "https://site.web.api.espn.com/apis/search/v2?query={y}%20NFL%20pass%20rush%20run%20stop%20blocking%20win%20rate%20rankings&limit=20&type=article"


def find_story(raw, season):
    """ESPN writes one win-rate page a season and keeps updating it. Find this season's."""
    for r in json.loads(raw).get("results", []):
        for c in r.get("contents", []):
            title, url = c.get("displayName") or "", (c.get("link") or {}).get("web") or ""
            if title.startswith(str(season)) and "win rate rankings" in title and url.startswith("https://www.espn.com/nfl/story/"):
                return url
    return None


def parse_win_rates(raw, season):
    """The article as ESPN's public news feed gives it, tables included -> (through, date changed, ratings)."""
    h = json.loads(raw)["headlines"][0]
    if not h["headline"].startswith(str(season)) or "win rate" not in h["headline"]:
        raise ValueError(f"not the {season} win-rate page")
    through = re.search(r"Last updated:\s*Through (Week \d+|[^,.]{3,40}?)(?: games)?,", BeautifulSoup(h["story"], "lxml").get_text(" "))
    out = {k: [] for _, k in SECTIONS} | {"team_pass_block": [], "team_run_block": []}
    plain = lambda x: re.sub(r"\s+", " ", BeautifulSoup(str(x), "lxml").get_text()).strip()
    rate = lambda x: int(x.split("%")[0])
    for t in h.get("inlines", []):
        if t.get("moduleType") != "table":
            continue
        cols, rows = t["json"]["header"], [[plain(c) for c in r] for r in t["json"]["body"]]
        if cols[0].lower() == "team":
            for r in rows:
                team = next((v for k, v in FULL.items() if r[0].startswith(k)), None)
                if team:
                    out["team_pass_block"].append(f"{team} {rate(r[cols.index('PBWR')])}")
                    out["team_run_block"].append(f"{team} {rate(r[cols.index('RBWR')])}")
            continue
        key = next((k for rule, k in SECTIONS if rule in t["headline"].lower()), None)
        col = next((i for i, c in enumerate(cols) if c.endswith("WR") and len(c) == 4), None)
        if key and col is not None:
            for r in rows:
                if len(r) > col and "%" in r[col]:
                    team = r[2].split("/")[-1].strip()
                    out[key].append(f"{r[1]} {base.FRANCHISE.get(team, CODES.get(team, team))} {rate(r[col])}")
    if not through or any(len(out[k]) < 15 for _, k in SECTIONS) or any(len(out[k]) != 32 for k in ("team_pass_block", "team_run_block")):
        raise ValueError(f"tables look wrong ({', '.join(f'{k} {len(v)}' for k, v in out.items())})")
    return through[1], h["lastModified"][:10], {k: ";".join(v) for k, v in out.items()}


def update_win_rates(season, today, status):
    f, label = DIR / f"win_rates_{season}.json", "Blocking and pass rush win rates (ESPN)"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    try:
        try:
            url = find_story(get(SEARCH.format(y=season)), season) or old.get("url")
        except (OSError, ValueError):
            url = old.get("url")
        if not url:
            if not old and int(today[5:7]) in (*range(5, 11),):
                status.append({"name": label, "updated": None, "ok": True, "note": f"ESPN hasn't started its {season} page yet"})
                return
            raise ValueError(f"no {season} page found")
        through, day, d = parse_win_rates(get(STORY.format(id=re.search(r"/id/(\d+)", url)[1])), season)
        week = lambda x: int(re.search(r"\d+", x)[0]) if re.search(r"\d+", x or "") else 99
        if week(through) < week(old.get("through")) and old.get("through"):
            raise ValueError(f"page went back to {through}")
        new = {"source": "ESPN win rates (tracking data from NFL Next Gen Stats)", "through": through, "updated": day, "url": url,
               "note": "ESPN publishes only the leaders at each position, so a missing player is unrated, not bad.", **d}
        f.write_text(json.dumps(new, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        status.append({"name": label, "updated": new["updated"], "ok": True, "note": f"Through {through}"})
    except Exception as e:
        status.append({"name": label, "updated": old.get("updated"), "ok": False, "note": f"Kept the last good copy: {e}" if old else f"Not available: {e}"})


def run(season=None, today=None, log=print):
    season, today, status = season or base.board_season(), today or date.today().isoformat(), []
    log(f"Refreshing {season + 1} cap numbers, general managers and win rates")
    update_cap(season + 1, today, status)
    update_gms(today, status)
    update_coaches(today, status)
    update_win_rates(season, today, status)
    for s in status:
        log(f"  {'ok  ' if s['ok'] else 'FAIL'} {s['name']} ({s['updated']}): {s['note']}")
    (DIR / "league_status.json").write_text(json.dumps({"updated": today, "sources": status}, indent=1) + "\n", encoding="utf-8")
    return status


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    raise SystemExit(0 if any(s["ok"] for s in run()) else 1)
