"""CSV discovery and loading (filename rules, then column signatures)."""

from __future__ import annotations

import logging
import os
import re

import pandas as pd

logger = logging.getLogger(__name__)


CSV_SIGNATURES: list[tuple[str, set[str], set[str]]] = [
    # (key, required_columns, forbidden_columns)
    # Order matters: more specific signatures first
    ("serves_selected", {"frame_hit", "team", "side", "phase", "rally"}, set()),
    ("serves_all", {"frame_hit", "team", "side", "phase", "status"}, {"rally", "reject_reason"}),
    ("rallies_selected", {"rally", "server", "start_frame", "end_frame"}, set()),
    ("players_frames", {"player", "x_m", "y_m", "speed_ms"}, set()),
    ("players_heatmap_cells", {"player", "x_from_m", "y_from_m", "seconds"}, set()),
    ("ball3d_xyz", {"X_m", "Y_m", "Z_m"}, {"player", "event"}),
    ("hits_rich", {"frame", "player", "kind", "confidence", "team_repeat"}, set()),
    ("hits_events", {"frame", "player"}, {"rally", "x_m", "y_m", "speed_ms", "x_from_m"}),
    ("all_events", {"frame", "event"}, {"player", "rally", "x_from_m"}),
    ("net_passes", {"sender", "receiver", "direction"}, set()),
    ("player_hand", {"player", "hand"}, {"frame", "x_m"}),
    ("players_stats", {"player", "team", "distance_m"}, {"frame"}),
]


COLUMN_ALIASES: dict[str, list[str]] = {
    "event": ["type", "event_type"],
    "player": ["player_id", "joueur", "id_player"],
    "frame": ["frame_num", "frame_id", "image"],
    "speed_out_ms": ["speed_after", "vitesse_sortie"],
    "speed_in_ms": ["speed_before", "vitesse_entree"],
    "X": ["ball_X", "x", "pos_x", "ball_x"],
    "Y": ["ball_Y", "y", "pos_y", "ball_y"],
    "Z": ["ball_Z", "z", "pos_z", "ball_z"],
    "x_m": ["x", "pos_x"],
    "y_m": ["y", "pos_y"],
    "speed_ms": ["speed", "vitesse"],
    "rally": ["rally_num", "rally_id"],
    "server": ["serveur"],
    "start_frame": ["frame_start", "debut_frame"],
    "end_frame": ["frame_end", "fin_frame"],
    "team": ["equipe", "team_id"],
    "side": ["cote"],
    "phase": ["match_phase"],
    "stroke": ["coup", "shot_type"],
    "confidence": ["conf", "score"],
    "hand": ["main", "hand_side"],
    "direction": ["dir"],
    "sender": ["envoyeur", "hitter"],
    "receiver": ["receveur", "catcher"],
    "distance_m": ["distance", "dist_m"],
}


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Rename columns using COLUMN_ALIASES so downstream code sees canonical names."""
    col_map = {}
    existing = set(df.columns)
    for canonical, aliases in COLUMN_ALIASES.items():
        if canonical in existing:
            continue
        for alias in aliases:
            if alias in existing and alias not in col_map:
                col_map[alias] = canonical
                break
    if col_map:
        df = df.rename(columns=col_map)
    return df


def _detect_csv_type(cols: set[str]) -> str | None:
    """Detect CSV type from column names. Returns the key or None."""
    for key, required, forbidden in CSV_SIGNATURES:
        if forbidden and forbidden & cols:
            continue
        if required <= cols:
            return key
    return None


CSV_KEYS: list[str] = [
    "players_heatmap_cells",
    "players_frames",
    "hits_events",
    "ball3d_xyz",
    "all_events",
    "rallies_selected",
    "hits_rich",
    "net_passes",
    "player_hand",
    "players_stats",
    "serves_selected",
    "serves_all",
]


def _clean_filename(fname: str) -> str:
    """Lower-case, drop spaces/brackets and trailing copy numbers: 'Hits_Events (8).csv' -> 'hits_events.csv'."""
    low = fname.lower().replace(" ", "").replace("(", "").replace(")", "")
    return re.sub(r"\d+\.csv$", ".csv", low)


def _filename_matches(key: str, low: str) -> bool:
    """Filename rule for CSV type *key* (low = cleaned filename)."""
    if key == "hits_rich":
        return ("hits" in low and "events" not in low
                and "candidates" not in low and "audio" not in low)
    if key == "serves_selected":
        return "serves" in low and "selected" in low
    if key == "serves_all":
        return "serves" in low and ("all" in low or "fused" in low)
    if key == "net_passes":
        return "net" in low and "pass" in low
    if key == "player_hand":
        return "player" in low and "hand" in low
    if key == "players_stats":
        return "players" in low and "stats" in low
    return all(part in low for part in key.split("_"))


def detect_csv_files(data_dir: str) -> dict[str, str | None]:
    """Map each CSV type to the file that provides it (None when absent).

    Detection order, first match wins and a file is used for one type only:
      1. exact canonical name (``hits_events.csv``, ``hits_events (3).csv``)
      2. filename rules (``_filename_matches``)
      3. column signature (``CSV_SIGNATURES``) for files whose name says nothing
    """
    found: dict[str, str | None] = {key: None for key in CSV_KEYS}

    csv_files: list[tuple[str, str]] = []
    for root, _dirs, files in os.walk(data_dir):
        for fname in sorted(files):
            if fname.lower().endswith(".csv"):
                csv_files.append((os.path.join(root, fname), fname))

    remaining = list(csv_files)

    def assign(rule) -> None:
        nonlocal remaining
        left = []
        for fpath, fname in remaining:
            key = rule(fpath, fname)
            if key is not None and found.get(key) is None:
                found[key] = fpath
            else:
                left.append((fpath, fname))
        remaining = left

    def exact(_fpath: str, fname: str) -> str | None:
        stem = _clean_filename(fname)[:-4]
        return stem if stem in found and found[stem] is None else None

    def by_name(_fpath: str, fname: str) -> str | None:
        low = _clean_filename(fname)
        for key in CSV_KEYS:
            if found[key] is None and _filename_matches(key, low):
                return key
        return None

    def by_columns(fpath: str, _fname: str) -> str | None:
        try:
            header = pd.read_csv(fpath, nrows=0)
        except Exception as exc:  # unreadable file: skip it, keep the others
            logger.warning("Cannot read CSV header %s: %s", fpath, exc)
            return None
        key = _detect_csv_type(set(header.columns))
        if key is None:
            key = _detect_csv_type(set(_normalize_columns(header).columns))
        return key if key is not None and found.get(key) is None else None

    assign(exact)
    assign(by_name)
    assign(by_columns)
    return found


def load_csvs(data_dir: str) -> dict[str, pd.DataFrame | None]:
    """Load every detected CSV of *data_dir* with normalized column names.

    A file that cannot be parsed is logged and skipped instead of failing the
    whole match; the type is then reported as missing (None).
    """
    mapping: dict[str, pd.DataFrame | None] = {}
    for key, fpath in detect_csv_files(data_dir).items():
        if fpath is None:
            mapping[key] = None
            continue
        try:
            mapping[key] = _normalize_columns(pd.read_csv(fpath))
        except Exception as exc:
            logger.warning("Cannot parse CSV %s (%s): %s", fpath, key, exc)
            mapping[key] = None
    return mapping
