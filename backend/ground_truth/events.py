"""Measure how right the AI is, event by event, against the video.

    python ground_truth/events.py prepare <match>   (from backend/)
    python ground_truth/events.py compare <match>

prepare writes ground_truth/<match>_evenements.csv: every event the AI saw
during the match rallies (serves, hits, bounces, net, walls), one per line,
for you to check on the video (see README.md). It never overwrites a sheet
that has already been filled in.

compare reads the filled sheet and prints, for each kind of event, the share
of AI events that really happened (precision), the share of real events the
AI saw (recall) and the share of found events whose detail is right. It also
prints the 3D error clues that need no annotation.

The AI rows are rebuilt from data/<match>/ by the same code for both
commands, so the sheet's row numbers always point to the same AI event.
"""

from __future__ import annotations

import csv
import io
import sys
import unicodedata
from glob import glob
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from compare import _read_text, _seconds  # noqa: E402
from spovio_metrics.constants import FPS, NET_Y  # noqa: E402

SERVICE_LINE_M = 6.95  # from the net
NEAR_LINE_M = 0.30  # a serve bounce this close to a box line is flagged
NET_CENTRE_M, NET_END_M = 0.88, 0.92  # FIP net height, centre and posts
GLASS_BACK_M = 3.0  # FIP: back walls are glass up to 3 m, then mesh
COLUMNS = ["n", "echange", "moment", "evenement", "ia_detail", "verdict", "correction",
           "vainqueur", "score", "remarque"]

SERVICE, HIT, BOUNCE, CROSS, NET, BACK, SIDE = (
    "Service", "Frappe", "Rebond", "Passage du filet", "Filet touché", "Mur du fond", "Mur de côté")
KINDS = [SERVICE, HIT, BOUNCE, CROSS, NET, BACK, SIDE]
_EVENT_KIND = {"floor_bounce": BOUNCE, "net_crossing": CROSS, "net_hit": NET,
               "wall_Y0": BACK, "wall_Y20": BACK, "wall_X0": SIDE, "wall_X10": SIDE}
VERDICTS = ("ok", "faux", "autre", "manquant")
# One line per rally, after its events, for the real winner and score
END = "Fin de l'échange"
WINNERS = ("A", "B", "?", "AUCUN")  # AUCUN: no point (missed 1st serve, let)


# ---------------------------------------------------------------- reading AI

def _csv(data_dir: Path, name: str) -> pd.DataFrame:
    found = glob(str(data_dir / f"*_{name}.csv"))
    if not found:
        raise FileNotFoundError(f"{name}.csv introuvable dans {data_dir}")
    return pd.read_csv(found[0])


def _fmt(s: float) -> str:
    return f"{int(s // 60)}:{s % 60:05.2f}"


def _m(v: float) -> str:
    return f"{v:.2f}".replace(".", ",") + " m"


def side_of_server(team: str, side: str) -> str:
    """The AI's serve side is the image side: the far team faces the camera,
    so its left is the server's right; the near team has its back to it."""
    right = (team == "far" and side == "left") or (team == "near" and side == "right")
    return "droite" if right else "gauche"


def is_right_of(x: float, low_half: bool) -> bool:
    """Facing the net, a player in the low half has his right at small x."""
    return x < 5 if low_half else x > 5


def side_wall_kind(dist_back_m: float, z: float, variant: int = 1) -> str:
    """Glass or mesh for a side-wall impact, FIP 'The Court' (variant 1:
    3 m high for 2 m then 2 m high for 2 m; variant 2: 3 m high for 4 m)."""
    if dist_back_m > 4:
        return "grillage"
    if variant == 1 and dist_back_m > 2:
        return "vitre" if z <= 2 else "grillage"
    return "vitre" if z <= 3 else "grillage"


class _Halves:
    """Which team stands in the low half (y < 10) at a frame."""

    def __init__(self, pf: pd.DataFrame):
        pf = pf.assign(team=pf["player"].map({"J1": "A", "J2": "A", "J3": "B", "J4": "B"}))
        mean = pf.groupby(["frame", "team"])["y_m"].mean().unstack()
        self.low_a = (mean["A"] < mean["B"]).dropna()

    def low_team(self, frame: float) -> str | None:
        idx = self.low_a.index
        if len(idx) == 0:
            return None
        j = int(idx.searchsorted(frame))
        i = min((k for k in (j - 1, j) if 0 <= k < len(idx)), key=lambda k: abs(idx[k] - frame))
        if abs(idx[i] - frame) > 2 * FPS:
            return None  # nobody tracked near this frame
        return "A" if self.low_a.iloc[i] else "B"

    def team_at(self, y: float, frame: float) -> str | None:
        low = self.low_team(frame)
        if low is None:
            return None
        return low if y < NET_Y else ("B" if low == "A" else "A")


def _team_name(team: str | None) -> str:
    return {"A": "A (J1/J2)", "B": "B (J3/J4)"}.get(team or "", "?")


def ai_rows(data_dir: Path) -> list[dict]:
    """Every AI event of the match rallies, in time order, with its detail."""
    serves = _csv(data_dir, "serves_selected")
    rallies = _csv(data_dir, "rallies_selected")
    events = _csv(data_dir, "all_events")
    hits = _csv(data_dir, "hit_candidates_all")
    halves = _Halves(_csv(data_dir, "players_frames"))
    ball = _csv(data_dir, "ball3d_xyz").sort_values("frame")

    match_serves = serves[serves["phase"] == "match"].sort_values("frame_hit")
    windows = []  # (rally number, first frame, last frame, serve row)
    for k, (_, s) in enumerate(match_serves.iterrows(), start=1):
        r = rallies[rallies["start_frame"] == s["frame_hit"]]
        end = float(r["end_frame"].iloc[0]) if len(r) else float(s["frame_hit"]) + 10 * FPS
        windows.append((k, float(s["frame_hit"]), end, s))

    def rally_of(frame: float) -> int | None:
        for k, a, b, _ in windows:
            if a - 2 <= frame <= b:
                return k
        return None

    items = []  # (frame, order, kind, detail)
    for _, a, _, s in windows:
        items.append((a, 0, SERVICE,
                      f"J{int(s['serve_player'])}, sert à {side_of_server(s['team'], s['side'])}"))
    for _, h in hits[hits["kind"] == "hit"].iterrows():
        if rally_of(h["frame"]) is None or pd.isna(h.get("player")):
            continue
        if any(abs(h["frame"] - a) <= 3 for _, a, _, _ in windows):
            continue  # the serve line already stands for this stroke
        items.append((float(h["frame"]), 1, HIT, f"J{int(h['player'])}"))

    first_bounce_done = set()
    for _, e in events.sort_values("t_sub").iterrows():
        kind = _EVENT_KIND.get(e["event"])
        frame = float(e["t_sub"])
        k = rally_of(frame)
        if kind is None or k is None:
            continue
        x, y, z = float(e["X"]), float(e["Y"]), float(e["Z"])
        team = halves.team_at(y, frame)
        low = y < NET_Y
        if kind == BOUNCE:
            detail = f"chez {_team_name(team)}"
            if not (0 <= x <= 10 and 0 <= y <= 20):
                detail += ", hors du terrain"
            serve = next(w for w in windows if w[0] == k)[3]
            if k not in first_bounce_done and _crossed_since(events, serve["frame_hit"], frame):
                first_bounce_done.add(k)
                detail += ", " + _serve_box(x, y, low)
        elif kind == CROSS:
            before = ball[(ball["frame"] < frame) & (ball["frame"] >= frame - 10)]
            src = halves.team_at(float(before["Y_m"].iloc[-1]), frame) if len(before) else None
            dst = ("B" if src == "A" else "A") if src else None
            detail = f"de {_team_name(src)} vers {_team_name(dst)}"
            clear = e.get("clearance_over_net_m")
            if pd.notna(clear):
                detail += f", {_m(float(clear))} au-dessus du filet"
        elif kind == NET:
            detail = f"à {_m(z)} de haut"
        elif kind == BACK:
            wall = "vitre" if z <= GLASS_BACK_M else "grillage"
            detail = f"chez {_team_name(team)}, {wall}, à {_m(z)} de haut"
        else:  # side wall
            dist = min(y, 20 - y)
            hand = "droit" if is_right_of(x, low) else "gauche"
            detail = (f"chez {_team_name(team)}, mur {hand} de cette équipe, à {_m(dist)} du fond, "
                      f"{side_wall_kind(dist, z)}, à {_m(z)} de haut")
        items.append((frame, 2, kind, detail))

    items.sort(key=lambda it: (it[0], it[1]))
    return [{"n": f"E{i:03d}", "echange": str(rally_of(f)), "moment": _fmt(f / FPS),
             "evenement": kind, "ia_detail": detail, "frame": f}
            for i, (f, _, kind, detail) in enumerate(items, start=1)]


def _crossed_since(events: pd.DataFrame, serve_frame: float, frame: float) -> bool:
    between = events[(events["t_sub"] > serve_frame) & (events["t_sub"] < frame)]
    return bool((between["event"] == "net_crossing").any())


def _serve_box(x: float, y: float, low: bool) -> str:
    """Where the first bounce after the serve lands, seen by the receivers."""
    depth = abs(y - NET_Y)
    if not (0 <= x <= 10 and 0 <= y <= 20):
        return "1er rebond du service hors du terrain"
    if depth > SERVICE_LINE_M:
        where = "1er rebond du service après la ligne de service"
    else:
        hand = "droit" if is_right_of(x, low) else "gauche"
        where = f"1er rebond du service dans le carré {hand} des receveurs"
    near = []
    if abs(depth - SERVICE_LINE_M) <= NEAR_LINE_M:
        near.append(f"ligne de service à {abs(depth - SERVICE_LINE_M) * 100:.0f} cm")
    if abs(x - 5) <= NEAR_LINE_M and depth <= SERVICE_LINE_M + NEAR_LINE_M:
        near.append(f"ligne centrale à {abs(x - 5) * 100:.0f} cm")
    return where + (f" (près de la {', '.join(near)})" if near else "")


# ------------------------------------------------------------------ prepare

def prepare(match: str) -> int:
    data_dir = HERE.parent / "data" / match
    sheet = HERE / f"{match}_evenements.csv"
    if sheet.exists():
        rows, _ = load_sheet(sheet)
        if any(r["verdict"] or r["vainqueur"] or r["score"] for r in rows):
            print(f"{sheet.name} est déjà rempli : rien n'est écrit. Supprimez-le pour repartir de zéro.")
            return 2
    rows = ai_rows(data_dir)
    with open(sheet, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS, extrasaction="ignore", restval="")
        w.writeheader()
        for line in with_end_rows(rows):
            w.writerow(line)
    counts = pd.Series([r["evenement"] for r in rows]).value_counts()
    print(f"{sheet.name} : {len(rows)} événements de l'IA, "
          + ", ".join(f"{counts.get(k, 0)} {k.lower()}" for k in KINDS))
    return 0


def end_rows(rows: list[dict]) -> list[dict]:
    """One 'Fin de l'échange' line per rally, numbered F01..., whose moment
    is the rally's serve (the point's start, as in the points sheet)."""
    return [{"n": f"F{int(r['echange']):02d}", "echange": r["echange"], "moment": r["moment"],
             "evenement": END, "ia_detail": "vainqueur et score à remplir", "frame": r["frame"]}
            for r in rows if r["evenement"] == SERVICE]


def with_end_rows(rows: list[dict]) -> list[dict]:
    """The AI rows with each rally's end line right after its last event."""
    ends = {e["echange"]: e for e in end_rows(rows)}
    out = []
    for i, r in enumerate(rows):
        out.append(r)
        last = i + 1 == len(rows) or rows[i + 1]["echange"] != r["echange"]
        if last and r["echange"] in ends:
            out.append(ends[r["echange"]])
    return out


# ------------------------------------------------------------------ compare

def _plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return " ".join(text.lower().split())


_KIND_BY_PLAIN = {_plain(k): k for k in [*KINDS, END]}


def load_sheet(path: Path) -> tuple[list[dict], list[str]]:
    """The sheet's lines, and the problems of the lines that cannot be read.
    Accepts VS Code and Excel (";" separators, Windows accents) sheets."""
    text = _read_text(path)
    first = text.splitlines()[0] if text else ""
    delimiter = ";" if first.count(";") > first.count(",") else ","
    rows, problems = [], []
    for line_no, row in enumerate(csv.DictReader(io.StringIO(text), delimiter=delimiter), start=2):
        cells = {k: (v or "").strip() for k, v in row.items() if isinstance(k, str)}
        get = cells.get
        verdict = _plain(get("verdict", ""))
        n = get("n", "")
        kind = _KIND_BY_PLAIN.get(_plain(get("evenement", "")))
        start = _seconds(get("moment", ""))
        winner = get("vainqueur", "").upper()
        if not n and not verdict and not winner:
            continue  # spare line
        if kind == END:
            if winner not in ("", *WINNERS):
                problems.append(f"ligne {line_no} : vainqueur « {get('vainqueur')} » (écrire A, B, ? ou aucun)")
                continue
            if not n and (start is None or not winner):
                problems.append(f"ligne {line_no} : une fin d'échange ajoutée demande le moment de son "
                                "service (m:ss.s) et le vainqueur")
                continue
            rows.append({"n": n, "echange": get("echange", ""), "moment_s": start, "evenement": END,
                         "verdict": "", "correction": "", "vainqueur": winner,
                         "score": get("score", ""), "remarque": get("remarque", "")})
            continue
        if verdict and verdict not in VERDICTS:
            problems.append(f"ligne {line_no} : verdict « {get('verdict')} » (écrire ok, faux, autre ou manquant)")
            continue
        if verdict == "manquant" and n:
            problems.append(f"ligne {line_no} : « manquant » va sur une ligne ajoutée, sans numéro n")
            continue
        if n and verdict not in ("", "ok", "faux", "autre"):
            problems.append(f"ligne {line_no} : verdict « {get('verdict')} » impossible sur une ligne de l'IA")
            continue
        if verdict == "manquant":
            if kind is None:
                problems.append(f"ligne {line_no} : événement « {get('evenement')} » inconnu "
                                f"(écrire {', '.join(KINDS)})")
                continue
            if start is None:
                problems.append(f"ligne {line_no} : moment « {get('moment')} » illisible (écrire m:ss.s)")
                continue
        if verdict == "autre" and not get("correction", ""):
            problems.append(f"ligne {line_no} : « autre » demande la bonne valeur dans la colonne correction")
            continue
        rows.append({"n": n, "echange": get("echange", ""), "moment_s": start, "evenement": kind,
                     "verdict": verdict, "correction": get("correction", ""),
                     "vainqueur": "", "score": "", "remarque": get("remarque", "")})
    return rows, problems


def measure(ai: list[dict], sheet: list[dict], windows: dict[str, tuple[float, float]]) -> dict:
    """Counts per kind. Recall only counts the rallies checked line by line,
    so a rally left half done does not look like a rally without misses."""
    by_n = {r["n"]: r for r in ai}
    verdict_of = {r["n"]: r for r in sheet if r["n"]}
    checked = {}
    for r in ai:
        checked.setdefault(r["echange"], []).append(bool(verdict_of.get(r["n"], {}).get("verdict", "")))
    done = {k for k, flags in checked.items() if all(flags)}
    stats = {k: {"ok": 0, "autre": 0, "faux": 0, "manquant": 0, "found_done": 0, "unchecked": 0}
             for k in KINDS}
    for n, a in by_n.items():
        v = verdict_of.get(n, {}).get("verdict", "")
        s = stats[a["evenement"]]
        if not v:
            s["unchecked"] += 1
            continue
        s[v] += 1
        if v in ("ok", "autre") and a["echange"] in done:
            s["found_done"] += 1
    for r in sheet:
        if r["verdict"] != "manquant":
            continue
        rally = r["echange"] or next((k for k, (a, b) in windows.items()
                                      if a - 0.1 <= r["moment_s"] <= b), "")
        if rally in done:
            stats[r["evenement"]]["manquant"] += 1
    for s in stats.values():
        found = s["ok"] + s["autre"]
        s["precision"] = found / (found + s["faux"]) if found + s["faux"] else None
        s["recall"] = s["found_done"] / (s["found_done"] + s["manquant"]) if s["found_done"] + s["manquant"] else None
        s["detail"] = s["ok"] / found if found else None
    return {"stats": stats, "rallies_done": len(done), "rallies": len(checked)}


def unknown_rows(ai: list[dict], sheet: list[dict]) -> list[str]:
    """Sheet lines whose number no longer matches the AI event (stale sheet)."""
    by_n = {r["n"]: r for r in ai}
    bad = []
    ends = {e["n"] for e in end_rows(ai)}
    for r in sheet:
        if r["evenement"] == END:
            if r["n"] and r["n"] not in ends:
                bad.append(r["n"])
        elif r["n"] and (r["n"] not in by_n or (r["evenement"] and r["evenement"] != by_n[r["n"]]["evenement"])):
            bad.append(r["n"])
    return bad


def truth_points(ai: list[dict], sheet: list[dict]) -> tuple[list[dict], list[float]]:
    """The points written on the end lines (not the 'aucun' ones), and the
    serve times of the end lines still empty. A point starts at its serve."""
    serve_s = {e["n"]: e["frame"] / FPS for e in end_rows(ai)}
    points, pending = [], []
    for r in sheet:
        if r["evenement"] != END:
            continue
        if not r["vainqueur"]:
            if r["n"] in serve_s:
                pending.append(serve_s[r["n"]])
            continue
        if r["vainqueur"] == "AUCUN":
            continue
        start = serve_s.get(r["n"], r["moment_s"]) if r["n"] else r["moment_s"]
        points.append({"point": r["n"] or "ajouté", "start_s": start, "server": "",
                       "winning_team": r["vainqueur"], "score": r["score"], "fin": r["remarque"]})
    return sorted(points, key=lambda p: p["start_s"]), pending


def games_by_server(points: list[dict]) -> list[str]:
    """Points won by A and B in each run of serves by the same player: the
    run ends when the server changes, which ends the game."""
    runs = []
    for p in points:
        if not runs or runs[-1][0] != p["server"]:
            runs.append([p["server"], 0, 0])
        runs[-1][1 if p["winning_team"] == "A" else 2] += 1
    return [f"{srv} {a}-{b}" for srv, a, b in runs]


def point_report(truth: list[dict], engines: dict[str, list[dict]],
                 pending: list[float] = ()) -> list[str]:
    """Each engine's points against the video: found, right winner, and the
    points it adds or misses. An engine point at the serve of an end line
    not filled in yet is not 'extra': it is just not checked yet."""
    from compare import MAX_GAP_S, match_points

    lines = []
    for name, app in engines.items():
        pairs, missed, extra = match_points(truth, app)
        extra = [a for a in extra if all(abs(a["start_s"] - s) > MAX_GAP_S for s in pending)]
        judged = [(t, a) for t, a in pairs if t["winning_team"] != "?"]
        ok = sum(t["winning_team"] == a["winning_team"] for t, a in judged)
        lines.append(f"Moteur {name} : {len(app)} points, retrouvés {len(pairs)} / {len(truth)}, "
                     f"bon vainqueur {ok} / {len(judged)}")
        for t, a in judged:
            if t["winning_team"] != a["winning_team"]:
                lines.append(f"  {_fmt(t['start_s'])} : vidéo {t['winning_team']} (score {t['score'] or '?'})"
                             f" | moteur {a['winning_team']} ({a.get('end_kind', '')})")
        lines += [f"  absent du moteur : {_fmt(t['start_s'])}" for t in missed]
        lines += [f"  en trop dans le moteur : {_fmt(a['start_s'])} serveur {a.get('server', '?')}"
                  for a in extra]
        lines.append("  points par série de services (moteur) : " + ", ".join(games_by_server(app)))
    return lines


def error_clues(data_dir: Path, ai: list[dict], sheet: list[dict]) -> list[str]:
    """3D error clues that need no annotation: a net touch above the net
    band, or a crossing below it, is impossible, so its gap is height error.
    Also lists the corrected serve bounces (their distance to the line)."""
    events = _csv(data_dir, "all_events")
    frames = {r["frame"] for r in ai}  # the sheet's events only
    ev = events[events["t_sub"].astype(float).isin(frames)]
    lines = []
    nets = ev[ev["event"] == "net_hit"]
    if len(nets):
        height = NET_CENTRE_M + (NET_END_M - NET_CENTRE_M) * (nets["X"] - 5).abs() / 5
        above = nets["Z"] - height
        n_above = int((above > 0).sum())
        lines.append(f"Filet touché au-dessus de la bande (impossible) : {n_above} sur {len(nets)}"
                     + (f" (jusqu'à {above.max():+.2f} m)" if n_above else ""))
    cross = ev[ev["event"] == "net_crossing"]
    if len(cross) and "clearance_over_net_m" in cross:
        below = int((cross["clearance_over_net_m"] < 0).sum())
        lines.append(f"Passages du filet sous la bande : {below} sur {len(cross)}"
                     f" (plus bas : {cross['clearance_over_net_m'].min():+.2f} m)")
    fixed = [r for r in sheet if r["verdict"] == "autre" and r["n"]]
    by_n = {r["n"]: r for r in ai}
    boxes = [by_n[r["n"]] for r in fixed if by_n.get(r["n"], {}).get("evenement", "") == BOUNCE
             and "1er rebond du service" in by_n[r["n"]]["ia_detail"]]
    if boxes:
        lines.append(f"Rebonds de service corrigés : {len(boxes)} (voir leur distance à la ligne dans ia_detail)")
        lines += [f"  {b['n']} à {b['moment']} : {b['ia_detail']}" for b in boxes]
    return lines


def current_engine_points(data_dir: Path) -> list[dict]:
    """The points of the app's engine (spovio_metrics)."""
    import contextlib
    import os

    from spovio_metrics.loader import load_csvs
    from spovio_metrics.pipeline import compute_all

    with open(os.devnull, "w") as devnull, contextlib.redirect_stdout(devnull), \
            contextlib.redirect_stderr(devnull):  # the loader prints warnings
        return compute_all(load_csvs(str(data_dir)))["points"]


def _pct(v: float | None) -> str:
    return "  —  " if v is None else f"{v * 100:5.1f} %"


def compare(match: str) -> int:
    data_dir = HERE.parent / "data" / match
    sheet_path = HERE / f"{match}_evenements.csv"
    if not sheet_path.exists():
        print(f"Introuvable : {sheet_path}. Lancez d'abord : python ground_truth/events.py prepare {match}")
        return 2
    sheet, problems = load_sheet(sheet_path)
    if problems:
        print(f"{sheet_path.name} : lignes illisibles, corrigez-les avant de comparer :")
        for p in problems:
            print("  " + p)
        return 2
    ai = ai_rows(data_dir)
    stale = unknown_rows(ai, sheet)
    if stale:
        print(f"{sheet_path.name} ne correspond plus aux données de l'IA (lignes {', '.join(stale[:10])}). "
              "Les CSV du match ont changé depuis la préparation de la fiche.")
        return 2
    windows = {}
    for r in ai:
        a, b = windows.get(r["echange"], (r["frame"] / FPS, r["frame"] / FPS))
        windows[r["echange"]] = (min(a, r["frame"] / FPS), max(b, r["frame"] / FPS))
    m = measure(ai, sheet, windows)
    print(f"{match} : {len(ai)} événements de l'IA, échanges vérifiés en entier : "
          f"{m['rallies_done']} / {m['rallies']}")
    print(f"\n{'Événement':<18}{'vérifiés':>9}{'précision':>11}{'rappel':>9}{'détail juste':>14}{'non vérifiés':>14}")
    for kind in KINDS:
        s = m["stats"][kind]
        seen = s["ok"] + s["autre"] + s["faux"]
        print(f"{kind:<18}{seen:>9}{_pct(s['precision']):>11}{_pct(s['recall']):>9}"
              f"{_pct(s['detail']):>14}{s['unchecked']:>14}")
    print("\nprécision = événements de l'IA qui ont eu lieu ; rappel = événements réels vus par l'IA"
          " (échanges vérifiés en entier) ; détail juste = sans correction.")
    fixed = [r for r in sheet if r["verdict"] in ("autre", "faux")]
    if fixed:
        by_n = {r["n"]: r for r in ai}
        print("\nÉvénements faux ou corrigés :")
        for r in fixed:
            a = by_n[r["n"]]
            note = f" -> {r['correction']}" if r["correction"] else ""
            print(f"  {a['n']} {a['moment']} {a['evenement']} : {r['verdict']} | IA : {a['ia_detail']}{note}")
    missing = [r for r in sheet if r["verdict"] == "manquant"]
    if missing:
        print("\nÉvénements manquants :")
        for r in sorted(missing, key=lambda r: r["moment_s"]):
            print(f"  {_fmt(r['moment_s'])} {r['evenement']} {r['correction'] or r['remarque']}".rstrip())
    truth, pending = truth_points(ai, sheet)
    print(f"\nVainqueur et score : {len(truth)} points notés"
          + (f", {len(pending)} fins d'échange encore vides" if pending else ""))
    if truth:
        print(f"  Score vidéo du dernier point noté : {truth[-1]['score'] or '?'}")
        for line in point_report(truth, {"actuel": current_engine_points(data_dir)}, pending):
            print("  " + line)
    clues = error_clues(data_dir, ai, sheet)
    if clues:
        print("\nIndices d'erreur 3D :")
        for c in clues:
            print("  " + c)
    return 0


if __name__ == "__main__":
    commands = {"prepare": prepare, "compare": compare}
    if len(sys.argv) != 3 or sys.argv[1] not in commands:
        print(__doc__)
        sys.exit(2)
    sys.exit(commands[sys.argv[1]](sys.argv[2]))
