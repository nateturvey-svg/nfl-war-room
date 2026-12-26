"""Checks on how the public draft boards are averaged."""
from scout import boards

NAMES = [f"Player {chr(97 + i // 26)}{chr(97 + i % 26)}|WR|School" for i in range(300)]


def test_a_gap_in_one_long_board_does_not_sink_a_first_rounder(tmp_path, monkeypatch):
    monkeypatch.setattr(boards, "DIR", tmp_path)
    d = tmp_path / "2030"
    d.mkdir()
    names = NAMES
    for f in ("a", "b", "c"):
        (d / f"{f}.txt").write_text(";".join(names[:20] + ["Skipped Man|OL|School"] + names[20:]), encoding="utf-8")
    (d / "d.txt").write_text(";".join(names), encoding="utf-8")
    ranks = boards.load(2030)[0].set_index("name")["rank"]
    assert ranks["Skipped Man"] <= 30
    assert ranks["Player aa"] == 1


def test_a_player_only_half_the_boards_rank_still_pays_for_it(tmp_path, monkeypatch):
    monkeypatch.setattr(boards, "DIR", tmp_path)
    d = tmp_path / "2030"
    d.mkdir()
    names = NAMES
    for f in ("a", "b"):
        (d / f"{f}.txt").write_text(";".join(names[:20] + ["Half Known|OL|School"] + names[20:]), encoding="utf-8")
    for f in ("c", "d"):
        (d / f"{f}.txt").write_text(";".join(names), encoding="utf-8")
    ranks = boards.load(2030)[0].set_index("name")["rank"]
    assert ranks["Half Known"] > 100
