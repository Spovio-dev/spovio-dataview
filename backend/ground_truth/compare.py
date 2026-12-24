"""Compare the app's points with a score annotated from the video.

    python ground_truth/compare.py <match>        (from backend/)

Reads ground_truth/<match>.csv (see README.md) and data/<match>/.
"""

from __future__ import annotations

import csv
import io
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from spovio_metrics.loader import load_csvs  # noqa: E402
from spovio_metrics.pipeline import compute_all  # noqa: E402

MAX_GAP_S = 4.0  # an annotated serve and an app point this close are the same point


def _seconds(text: str) -> float | None:
    """'2:10.9', '2:10,9' (decimal comma) or '130.9' -> seconds; None if unreadable.

    Three parts ('00:02:10') are refused: Excel turns a typed '2:10' into
    2 h 10 min, so such a time cannot be trusted.
    """
    text = text.strip().replace(",", ".")
    if not text:
        return None
    parts = text.split(":")
    if len(parts) > 2:
        return None
    try:
        value = 0.0
        for part in parts:
            value = value * 60 + float(part)
        return value
    except ValueError:
        return None


def _fmt(s: float) -> str:
    return f"{int(s // 60)}:{s % 60:04.1f}"


def _read_text(path: Path) -> str:
    """The sheet as text: UTF-8 (VS Code), else Windows-1252 (Excel in French)."""
    raw = path.read_bytes()
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252")


def load_truth(path: Path) -> tuple[list[dict], list[str]]:
    """Annotated points, and the problems of the lines that could not be read.

    Accepts the sheet as VS Code or Excel saves it: "," or ";" separators,
    UTF-8 or Windows-1252, decimal comma in the times.
    """
    text = _read_text(path)
    first = text.splitlines()[0] if text else ""
    delimiter = ";" if first.count(";") > first.count(",") else ","
    rows, problems = [], []
    for line_no, row in enumerate(csv.DictReader(io.StringIO(text), delimiter=delimiter), start=2):
        debut = (row.get("debut") or "").strip()
        winner = (row.get("vainqueur") or "").strip().upper()
        filled = any((v or "").strip() for k, v in row.items() if k not in (None, "point"))
        if not filled:
            continue  # spare line
        start = _seconds(debut)
        if start is None:
            problems.append(f"ligne {line_no} : début « {debut} » illisible (écrire m:ss ou m:ss.s, ex. 2:10.9)")
            continue
        if winner not in ("A", "B", "?"):
            problems.append(f"ligne {line_no} : vainqueur « {winner} » (écrire A, B ou ?)")
            continue
        rows.append({
            "point": (row.get("point") or "").strip(),
            "start_s": start,
            "server": (row.get("serveur") or "").strip().upper(),
            "winning_team": winner,
            "fin": (row.get("fin") or "").strip(),
            # a comma typed in the remark (outside Excel) splits it: keep it all
            "remarque": ", ".join(
                part.strip() for part in [row.get("remarque") or "", *(row.get(None) or [])]
                if part and part.strip()
            ),
        })
    return rows, problems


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


def main(match: str, truth_path: Path | None = None) -> int:
    truth_path = truth_path or HERE / f"{match}.csv"
    data_dir = HERE.parent / "data" / match
    if not truth_path.exists() or not data_dir.exists():
        print(f"Introuvable : {truth_path} ou {data_dir}")
        return 2
    truth, problems = load_truth(truth_path)
    if problems:
        print(f"{truth_path.name} : lignes illisibles, corrigez-les avant de comparer :")
        for problem in problems:
            print("  " + problem)
        return 2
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
    # A point whose winner is not clear on the video ("?") is matched (it is a
    # point) but not judged: a guessed winner could validate a wrong rule
    unclear = [(t, a) for t, a in pairs if t["winning_team"] == "?"]
    judged = [(t, a) for t, a in pairs if t["winning_team"] != "?"]
    winner_ok = sum(t["winning_team"] == a["winning_team"] for t, a in judged)
    server_ok = sum(t["server"] == a["server"] for t, a in pairs if t["server"])
    with_server = sum(1 for t, _ in pairs if t["server"])

    print(f"{match} : {len(truth)} points annotés, {len(app)} points dans l'app")
    score = lambda pts: {k: sum(p["winning_team"] == k for p in pts) for k in "AB"}  # noqa: E731
    doubt = sum(t["winning_team"] == "?" for t in truth)
    print(f"  Score vidéo {score(truth)}" + (f" + {doubt} douteux" if doubt else "")
          + f"  |  score app {score(app)}")
    print(f"  Points retrouvés : {len(pairs)} / {len(truth)}")
    print(f"  Bon vainqueur    : {winner_ok} / {len(judged)}"
          + (f"  ({len(unclear)} point(s) douteux non jugés)" if unclear else ""))
    if with_server:
        print(f"  Bon serveur      : {server_ok} / {with_server}")

    wrong = [(t, a) for t, a in judged if t["winning_team"] != a["winning_team"]]
    if wrong:
        print("\nVainqueur différent :")
        for t, a in wrong:
            doubt = "" if a["sure"] else " (incertain)"
            print(f"  point {t['point']} à {_fmt(t['start_s'])} : vidéo {t['winning_team']} {t['fin']}"
                  f" | app {a['winning_team']} ({a['end_kind']}, dernière frappe {a['last_hitter']}){doubt}")
    if unclear:
        print("\nPoints douteux sur la vidéo (à revoir, non jugés) :")
        for t, a in unclear:
            print(f"  point {t['point']} à {_fmt(t['start_s'])} : {t['remarque'] or 'sans remarque'}"
                  f" | app {a['winning_team']} ({a['end_kind']}, dernière frappe {a['last_hitter']})")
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
