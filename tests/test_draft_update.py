"""python -m pytest tests/test_draft_update.py   (no internet needed)"""
import json

import pytest

from scout import draft_update as u

PAGE = """
==Trades involving draft picks==
===Round 1===
*'''Green Bay → Dallas (PD).''' Green Bay traded a first-round selection to Dallas in exchange for DE [[Micah Parsons]].<ref>x</ref>
*'''Dallas → NY Jets (PD).''' Dallas traded a first-round selection to the NY Jets in exchange for DT [[Quinnen Williams]]. New York will receive whichever is earlier of the two.
===Round 6===
*'''LA Rams → Baltimore → Miami.''' Multiple trades:<br>
{{in5|7}}'''LA Rams → Baltimore (PD).''' For CB [[A B]].<br>
{{in5|7}}'''Baltimore → Miami (PD).''' Baltimore traded a sixth-round selection in exchange for S [[C D]].
*'''Atlanta → Seattle (PD).''' Atlanta traded a conditional sixth-round selection to Seattle in exchange for T [[Michael Jerrell]].
*'''Denver → Chicago (PD).''' Denver traded a sixth-round selection to Chicago in exchange for G [[E F]].
*'''Chicago → Tampa Bay (PD).''' Chicago traded a sixth-round selection to Tampa Bay in exchange for G [[G H]].
*'''Chicago → Buffalo (PD).''' Chicago traded a sixth-round selection to Buffalo in exchange for G [[I J]].
==Next==
"""


def test_trades():
    t = {(r["round"], r["original"]): r for r in u.parse_trades(PAGE)}
    assert t[1, "GB"]["owner"] == t[1, "DAL"]["owner"] == "DAL_OR_NYJ"  # keeps the worse, sends the better
    assert t[6, "LA"]["owner"] == "MIA"
    assert t[6, "ATL"]["condition"] == "Conditional pick." and t[6, "ATL"]["note"] == "Michael Jerrell trade"
    assert {t[6, "CHI"]["owner"], t[6, "DEN"]["owner"]} == {"TB", "BUF"} and "best guess" in t[6, "DEN"]["condition"]


def test_table():
    row = "{{NFLDraft-row |round=1 |picknum=%s |team=%s |note=%s{{refn|'''No. 2'''}} |probowl= }}"
    rows = u.parse_table(row % (1, "Las Vegas Raiders", "") + row % (2, "Los Angeles Rams", "from Atlanta via Miami"))
    assert [(r["pick"], r["from"], r["owner"]) for r in rows] == [(1, "LV", "LV"), (2, "ATL", "LA")]
    assert not u.full_order(rows)


@pytest.fixture
def folder(tmp_path, monkeypatch):
    monkeypatch.setattr(u, "DIR", tmp_path)
    (tmp_path / "2027").mkdir()
    return tmp_path


def test_a_broken_page_keeps_the_last_good_copy(folder, monkeypatch):
    f = folder / "2027" / "espn.txt"
    good = "# ESPN scouts' board, updated 2027-01-01\n" + ";".join(f"Player{chr(97 + i // 26)}{chr(97 + i % 26)}|QB|X" for i in range(100)) + "\n"
    f.write_text(good)
    (folder / "traded_picks_2027.csv").write_text("round,original,owner,note,condition,source\n1,GB,DAL,x,,y\n")
    for page in ("<html><title>2027</title>redesigned</html>", json.dumps({"items": [], "parse": {"wikitext": "vandalised"}})):
        monkeypatch.setattr(u, "get", lambda *a, page=page: page)
        status = u.run(2027, "2027-02-01", log=lambda *a: None)
        assert f.read_text() == good and "DAL" in (folder / "traded_picks_2027.csv").read_text()
        assert not any(s["ok"] for s in status if "order" not in s["name"])
        assert not (folder / "draft_order_2027.json").exists()


def test_one_spelling_per_player():
    b = u.same_names({"a": [("Brauntae Johnson", "S", "Notre Dame"), ("Peyton Bowen", "S", "Oklahoma")], "b": [("Tae Johnson", "S", "Notre Dame"), ("Eli Bowen", "CB", "Oklahoma")]})
    assert [r[0] for r in b["b"]] == ["Brauntae Johnson", "Eli Bowen"]
