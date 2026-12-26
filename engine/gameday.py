"""Change a prediction when the real lineups are announced."""


def shares(regulars, playing):
    """Share of usual offensive (non-QB) and defensive snaps that will play. playing: player id -> 0 to 1."""
    off = [0.0, 0.0]
    dfn = [0.0, 0.0]
    for r in regulars:
        w = playing.get(r["id"], 0)
        if r["pos"] != "QB":
            off[0] += r["off"] * w
            off[1] += r["off"]
        dfn[0] += r["def"] * w
        dfn[1] += r["def"]
    return (off[0] / off[1] if off[1] else 1.0), (dfn[0] / dfn[1] if dfn[1] else 1.0)


def adjust(pred, weights, lineups, teams):
    """Return the game's factor pushes after lineup changes.

    weights: factor -> model weight. lineups: {"home": (qb name, set of ids out), "away": ...}.
    Anyone not ruled out is assumed to play, including players listed as questionable.
    """
    push = dict(pred["push"])
    for side, sign in (("home", 1), ("away", -1)):
        qb, out = lineups[side]
        team = teams[pred[side]]
        playing = {r["id"]: float(r["on_team"] and r["id"] not in out) for r in team["regulars"]}
        off, dfn = shares(team["regulars"], playing)
        was = pred["lineup"][side]
        push["avail_off"] += sign * weights["avail_off"] * (off - was["off"])
        push["avail_def"] += sign * weights["avail_def"] * (dfn - was["def"])
        if qb in team["qbs"]:
            push["qb_change"] += sign * weights["qb_change"] * (team["qbs"][qb] - was["qb"])
    return push
