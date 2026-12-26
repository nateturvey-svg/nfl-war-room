"""Average the public draft boards in data/boards/<year>/ and drop players who are staying in school.

Each board is a .txt file: names in rank order, separated by semicolons. The first time a player appears
in any file, give his position and school too, as Name|POS|School. Lines starting with # are notes.
returning.txt and declared.txt list players who have announced. scout/draft_update.py rewrites these files;
you can also edit them by hand. A board that falls 45 days behind the newest one stops counting.
"""
import json
import re
from datetime import date

import pandas as pd

from engine import data as base

from .college import norm

DIR = base.CACHE.parent / "boards"
STATUS = {"returning", "declared"}
STALE = 45  # days
SPELL = {"espn": "ESPN", "drafttek": "DraftTek"}


def _dated(f):
    m = re.search(r"\d{4}-\d\d-\d\d", f.read_text(encoding="utf-8").splitlines()[0])
    return date.fromisoformat(m[0]) if m else None


def status(name="status.json"):
    """When each source last updated and whether it could be read, for the draft and cap pages."""
    f = DIR / name
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def _names(f):
    text = "\n".join(x for x in f.read_text(encoding="utf-8").splitlines() if not x.startswith("#"))
    return [x.strip() for x in re.split(r"[;\n]", text) if x.strip()]


def load(year):
    d = DIR / str(year)
    if not d.exists():
        return None, []
    ranks, info, sources = {}, {}, []
    files = [f for f in sorted(d.glob("*.txt")) if f.stem not in STATUS]
    newest = max((_dated(f) for f in files if _dated(f)), default=None)
    files = [f for f in files if not newest or not _dated(f) or (newest - _dated(f)).days <= STALE]
    for f in files:
        names = _names(f)
        first = f.read_text(encoding="utf-8").splitlines()[0]
        sources.append({"name": SPELL.get(f.stem, f.stem.replace("_", " ").title()), "updated": str(_dated(f) or ""), "note": first.lstrip("# ") if first.startswith("#") else ""})
        for i, x in enumerate(names):
            n, *rest = x.split("|")
            ranks.setdefault(norm(n), {})[f.stem] = i + 1
            if rest or norm(n) not in info:
                info[norm(n)] = {"name": n, **({"position": rest[0], "school": rest[1]} if len(rest) == 2 else {})}
    length = {f.stem: len(_names(f)) for f in files}
    said = {s: {norm(x.split("|")[0]) for x in _names(d / f"{s}.txt")} if (d / f"{s}.txt").exists() else set() for s in STATUS}
    rows = []
    for k, r in ranks.items():
        if k in said["returning"] or "position" not in info[k] or len(files) > 2 and len(r) < 2:  # one board alone is not a consensus
            continue
        # A board that stops before reaching a player still says something: he is below its last spot.
        known = sum(r.values()) / len(r)
        # When most boards rank him, one long board leaving him out is usually a gap in that list, so it can't cost him more than twice his worst rank.
        cap = 2 * max(r.values()) if len(r) > len(files) / 2 else float("inf")
        full = [r.get(f, min(max(length[f] * 1.15, known), cap)) for f in length]
        rows.append({**info[k], "boards": len(r), "average_rank": round(sum(full) / len(full), 1), "best": min(r.values()), "worst": max(r.values()), "declared": k in said["declared"]})
    out = pd.DataFrame(rows).sort_values(["average_rank", "boards"], ascending=[True, False]).reset_index(drop=True)
    out.insert(0, "rank", out.index + 1)
    return out, sources
