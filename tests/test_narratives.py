import json
from datetime import date

from scout import narratives
from scout.boards import DIR

DATA = json.loads((DIR / "narratives.json").read_text(encoding="utf-8"))


def test_every_team_has_one_claim_with_a_link_and_a_date():
    assert len(DATA["teams"]) == 32
    for t, x in DATA["teams"].items():
        assert x["url"].startswith("https://") and x["outlet"], t
        assert date.fromisoformat(x["date"]) <= date.fromisoformat(DATA["checked"]), t
        assert x["claim"] == "close" or x["tests"], t


def test_old_claims_stop_being_shown():
    checked = date.fromisoformat(DATA["checked"])
    assert len(narratives.run(checked)["teams"]) == 32
    assert narratives.run(date.fromordinal(checked.toordinal() + DATA["days"] + 1))["teams"] == {}
