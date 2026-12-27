import copy
import json

import check_site

F, S = (json.loads((check_site.DATA / f).read_text(encoding="utf-8")) for f in ("forecast.json", "scouting.json"))


def test_the_saved_numbers_pass():
    assert check_site.forecast(F) == [] and check_site.scouting(S) == []


def test_broken_numbers_are_caught():
    d = copy.deepcopy(F)
    next(iter(d["teams"].values()))["champion"] += .5
    d["predictions"][0]["spread_line"] = 3
    d["predictions"].append(d["predictions"][0])
    assert set(check_site.forecast(d)) == {"title odds don't add up to one champion", "betting data got in", "a game is listed twice"}
    d = copy.deepcopy(S)
    d["free_agents"].append(d["free_agents"][0])
    del d["teams"]["NYJ"]
    assert set(check_site.scouting(d)) == {"there are not 32 teams", "a free agent is listed twice"}
