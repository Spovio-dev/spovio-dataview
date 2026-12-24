"""Compare the app's points with a score annotated from the video.

    python ground_truth/compare.py <match>        (from backend/)

Reads ground_truth/<match>.csv (see README.md) and data/<match>/.
"""

from __future__ import annotations

import csv
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from spovio_metrics.loader import load_csvs  # noqa: E402
from spovio_metrics.pipeline import compute_all  # noqa: E402

MAX_GAP_S = 4.0  # an annotated serve and an app point this close are the same point


def _seconds(text: str) -> float | None:
    text = text.strip()
    if not text:
        return None
    parts = text.split(":")
    try:
        value = 0.0
        for part in parts:
            value = value * 60 + float(part)
        return value
    except ValueError:
        return None


def _fmt(s: float) -> str:
    return f"{int(s // 60)}:{s % 60:04.1f}"


def load_truth(path: Path) -> list[dict]:
    rows = []
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            start = _seconds(row.get("debut", ""))
            winner = (row.get("vainqueur") or "").strip().upper()
            if start is None or winner not in ("A", "B"):
                continue  # empty or incomplete line
            rows.append({
                "point": (row.get("point") or "").strip(),
                "start_s": start,
                "server": (row.get("serveur") or "").strip().upper(),
                "winning_team": winner,
                "fin": (row.get("fin") or "").strip(),
            })
    return rows


def match_points(truth: list[dict], app: list[dict]) -> tuple[list, list, list]:
    """Pair each annotated point with the closest unused app point in time."""
    pairs, used = [], set()
    for t in truth:
        best, best_gap = None, MAX_GAP_S
        for i, a in enumerate(app):
            gap = abs(a["start_s"] - t["start_s"])
            if i not in used and gap <= best_gap:
                best, best_gap = i, gap
        if best is not None:
            used.add(best)
            pairs.append((t, app[best]))
        else:
            pairs.append((t, None))
    extra = [a for i, a in enumerate(app) if i not in used]
    missed = [t for t, a in pairs if a is None]
    return [(t, a) for t, a in pairs if a is not None], missed, extra


def main(match: str) -> int:
    truth_path = HERE / f"{match}.csv"
    data_dir = HERE.parent / "data" / match
    if not truth_path.exists() or not data_dir.exists():
        print(f"Introuvable : {truth_path} ou {data_dir}")
        return 2
    truth = load_truth(truth_path)
    if not truth:
        print(f"Aucun point annoté dans {truth_path.name} (colonnes debut et vainqueur).")
        return 2
    with open(os.devnull, "w") as devnull:  # the loader prints warnings
        stdout, sys.stdout = sys.stdout, devnull
        try:
            app = compute_all(load_csvs(str(data_dir)))["points"]
        finally:
            sys.stdout = stdout

    pairs, missed, extra = match_points(truth, app)
    winner_ok = sum(t["winning_team"] == a["winning_team"] for t, a in pairs)
    server_ok = sum(t["server"] == a["server"] for t, a in pairs if t["server"])
    with_server = sum(1 for t, _ in pairs if t["server"])

    print(f"{match} : {len(truth)} points annotés, {len(app)} points dans l'app")
    score = lambda pts: {k: sum(p["winning_team"] == k for p in pts) for k in "AB"}  # noqa: E731
    print(f"  Score vidéo {score(truth)}  |  score app {score(app)}")
    print(f"  Points retrouvés : {len(pairs)} / {len(truth)}")
    print(f"  Bon vainqueur    : {winner_ok} / {len(pairs)}")
    if with_server:
        print(f"  Bon serveur      : {server_ok} / {with_server}")

    wrong = [(t, a) for t, a in pairs if t["winning_team"] != a["winning_team"]]
    if wrong:
        print("\nVainqueur différent :")
        for t, a in wrong:
            doubt = "" if a["sure"] else " (incertain)"
            print(f"  point {t['point']} à {_fmt(t['start_s'])} : vidéo {t['winning_team']} {t['fin']}"
                  f" | app {a['winning_team']} ({a['end_kind']}, dernière frappe {a['last_hitter']}){doubt}")
    bad_server = [(t, a) for t, a in pairs if t["server"] and t["server"] != a["server"]]
    if bad_server:
        print("\nServeur différent :")
        for t, a in bad_server:
            print(f"  point {t['point']} à {_fmt(t['start_s'])} : vidéo {t['server']} | app {a['server']}")
    if missed:
        print("\nPoints de la vidéo absents de l'app :")
        for t in missed:
            print(f"  point {t['point']} à {_fmt(t['start_s'])} (serveur {t['server'] or '?'})")
    if extra:
        print("\nPoints de l'app absents de la vidéo :")
        for a in extra:
            print(f"  {_fmt(a['start_s'])} serveur {a['server']}, gagné par {a['winning_team']} ({a['end_kind']})")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
