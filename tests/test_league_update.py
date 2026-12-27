"""python -m pytest tests/test_league_update.py   (no internet needed)"""
import json
import shutil

import pytest

from scout import league_update as u


def table(rows):
    return "<table>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows) + "</table>"


def space(year, top, room=10_000_000):
    rows = [["Team", "Cap Space"]] + [[n, f"${room:,}" if n != "Texans" else "($54,075,000)"] for n in u.NICK.values()]
    return f'<div id="season-{year}">Base Salary Cap: ${top * 1_000_000:,} {table(rows)}</div>'


def test_space():
    top, room = u.parse_space(space(2027, 330), 2027)
    assert top == 330 and room["HOU"] == -54.075 and room["NYJ"] == 10
    with pytest.raises(ValueError):
        u.parse_space(space(2027, 330).replace("Jets", "?"), 2027)


def test_cap_moves_only_on_news():
    f = {"cap": 325.0, "cap_low": 315.0, "cap_high": 327.0, "cap_after": 350.0, "cap_note": "x", "space_cap": 327.0}
    u.move_cap(f, 327.0, 352.0, "2027-01-02")
    assert f["cap"] == 325 and f["cap_after"] == 350 and f["cap_note"] == "x"
    u.move_cap(f, 321.5, 352.0, "2027-01-29")
    assert f["cap"] == f["space_cap"] == 321.5 and f["cap_low"] < 321.5 < f["cap_high"] and "$321.5M" in f["cap_note"]


def test_gms():
    row = "|-\n|align=\"left\"|[[%s]]\n|align=\"left\"|%s\n|[[2026 season|%s]]\n|<ref>{{cite web|date=%s}}</ref>\n"
    page = "\n===NFL===\n{|\n" + row % ("Indianapolis Colts", "[[Ed Dodds]]{{efn|Interim, replaced [[Chris Ballard (executive)|Chris Ballard]]}}", 2026, "October 19, 2026") + \
        row % ("New York Jets", "[[Darren Mougey]]", 2025, "January 25, 2025") + row % ("Los Angeles Rams", "Vacant", "", "") + row % ("Miami Dolphins", "[[New Man]]", 2027, "January 9, 2027") + "|}\n"
    now = u.parse_gms(page)
    assert now["IND"] == ("Ed Dodds", 2026, 10, True) and now["LA"][0] == "Vacant"
    rows = [{"team": t, "gm": g, "since": "2017", "note": n} for t, g, n in (("IND", "Chris Ballard", ""), ("NYJ", "Darren Mougey", "mine"), ("LA", "Les Snead", ""), ("MIA", "Old Man", ""))]
    assert len(u.merge_gms(rows, now, "2027-01-10")) == 3
    ind, nyj, la, mia = rows
    assert ind["gm"] == "Ed Dodds" and ind["since"] == "2027" and ind["note"].startswith("Interim since October 2026")
    assert nyj["note"] == "mine" and nyj["since"] == "2017"          # same person: hand-written details stay
    assert la["gm"] == "Position open" and la["since"] == "2028"
    assert mia["since"] == "2027" and mia["note"] == "Hired January 2027, replacing Old Man"
    assert u.merge_gms(rows, now, "2027-01-12") == []                # nothing new the second time


def test_calendar():
    entry = "<div><h3>%s</h3><p>%s</p></div>"
    page = "MARCH 2028" + entry % ("MONDAY • JANUARY 10", "Clubs may begin signing 2028 free agents.") + entry % ("MONDAY • JANUARY 3", "Early deadline to apply for Special Eligibility.") + \
        entry % ("TUESDAY • JANUARY 18", "Deadline to apply for Special Eligibility.") + entry % ("SUNDAY • FEBRUARY 13", "Super Bowl LXII at X.") + \
        entry % ("WEDNESDAY • FEBRUARY 16", "Until March 1, clubs may designate Franchise or Transition Players.") + entry % ("WEDNESDAY • MARCH 1", "Deadline for clubs to designate Franchise or Transition Players.") + \
        entry % ("WEDNESDAY • MARCH 8", "The 2028 League Year and free agency signing period begins.") + entry % ("THURSDAY • APRIL 27, 2028 - SATURDAY • APRIL 29, 2028", "NFL Draft presented by X (Somewhere).")
    last = [["2027-02-14", "Super Bowl LXI"], ["2027-04-23", "Last day for restricted free agents to sign offer sheets"], ["2027-06-02", "Cuts made after June 1 push part of the dead money to 2028"]]
    guess = u.expected_dates(last)
    assert ["2028-02-13", "Super Bowl (expected)"] in guess and ["2028-06-02", "Cuts made after June 1 push part of the dead money to 2029"] in guess
    d = dict((b, a) for a, b in u.parse_dates(page, 2028, guess))
    assert d["Super Bowl LXII"] == "2028-02-13" and d["Deadline for underclassmen to enter the draft"] == "2028-01-18"
    assert d["Tag deadline, 4 PM ET"] == "2028-03-01" and d["NFL Draft begins in Somewhere"] == "2028-04-27"
    assert "Super Bowl (expected)" not in d and "Last day for restricted free agents to sign offer sheets (expected)" in d


def test_win_rates():
    def grid(name, header, body):
        return {"moduleType": "table", "headline": name, "json": {"header": header, "body": body}}

    heads = [("Edge pass rush win rate rankings", "PRWR"), ("OT pass block win rate rankings", "PBWR"), ("DT run stop win rate rankings", "RSWR"), ("OT run block win rate rankings", "RBWR")]
    tables = [grid(h, ["Rank", "Name", "Team", "Wins", "Plays", c], [[str(i), f"<a href='x'>Player {i} Jr.</a>", "LAR", "1", "2", f"{60 + i}%"] for i in range(20)]) for h, c in heads]
    city = {v: k for k, v in u.FULL.items()}
    tables.append(grid("NFL team win rate rankings", ["team", "PRWR", "RSWR", "PBWR", "RBWR"], [[f"{city[t]} {n}", "48% (18)", "29% (15)", "39% (31)", "72% (27)"] for t, n in u.NICK.items()]))
    page = {"headline": "2026 NFL pass rush, run stop, blocking win rate rankings", "story": "<em>Last updated: Through Week 16 games, Dec. 29</em>", "lastModified": "2026-12-29T18:00:00Z", "inlines": tables}
    through, day, d = u.parse_win_rates(json.dumps({"headlines": [page]}), 2026)
    assert (through, day) == ("Week 16", "2026-12-29") and d["pass_block"].startswith("Player 0 Jr. LA 60;")
    assert "NYJ 39" in d["team_pass_block"] and "LA 72" in d["team_run_block"]
    with pytest.raises(ValueError):
        u.parse_win_rates(json.dumps({"headlines": [page]}), 2027)


def test_broken_pages_change_nothing(tmp_path, monkeypatch):
    for f in ("cap_2027.json", "gms.csv", "win_rates_2026.json"):
        shutil.copy(u.DIR / f, tmp_path / f)
    monkeypatch.setattr(u, "DIR", tmp_path)
    before = {f.name: f.read_text() for f in tmp_path.iterdir()}

    def down(*a):
        raise OSError("down")
    for page in (down, lambda *a: "<html>redesigned</html>", lambda *a: json.dumps({"parse": {"wikitext": "x"}})):
        monkeypatch.setattr(u, "get", page)
        assert not any(s["ok"] for s in u.run(2026, "2027-01-05", log=lambda *a: None))
        for name, text in before.items():
            now = (tmp_path / name).read_text()
            assert json.loads(now) == json.loads(text) if name.endswith("json") else now == text


def test_a_new_season_gets_its_own_cap_file(tmp_path, monkeypatch):
    shutil.copy(u.DIR / "cap_2027.json", tmp_path / "cap_2027.json")
    monkeypatch.setattr(u, "DIR", tmp_path)
    monkeypatch.setattr(u, "get", lambda url, *a: space(2028, 350) if "space" in url else "")
    u.update_cap(2028, "2027-05-10", [])
    old, new = (json.loads((tmp_path / f"cap_{y}.json").read_text()) for y in (2027, 2028))
    assert set(old) - set(new) == set() and new["cap"] == 350 and new["tags"]["QB"] > old["tags"]["QB"] and new["dates"][0][0].startswith("2028")
