"""
SPOVIO — Padel match analytics computation engine.

Reads 6 CSV DataFrames produced by the IA pipeline and returns
fully-computed metrics for every UI tab.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
FPS = 25
DT = 1.0 / FPS  # 0.04 s per frame
NET_Y = 10.0  # metres — net position on the Y axis
COURT_WIDTH = 10.0
COURT_LENGTH = 20.0

TEAM_PLAYERS = {"A": ["J1", "J2"], "B": ["J3", "J4"]}
PLAYER_TEAM = {"J1": "A", "J2": "A", "J3": "B", "J4": "B"}
PLAYER_SLOT = {"J1": 1, "J2": 2, "J3": 3, "J4": 4}

# Sprint detection
SPRINT_SPEED_THRESHOLD = 2.5  # m/s  (~9 km/h) — padel has short bursts
SPRINT_MIN_FRAMES = 8  # 0.32 s

# Intensity buckets (m/s)
INTENSITY_LOW = 1.5
INTENSITY_HIGH = 3.5

# Default player weight for calorie calc
DEFAULT_WEIGHT_KG = 75
MET_PADEL = 8.0

# Partner distance optimal band (m)
PARTNER_DIST_MIN = 5.0
PARTNER_DIST_MAX = 7.0


# ===================================================================
# Helpers
# ===================================================================

def _safe_float(v: Any, default: float = 0.0) -> float:
    try:
        f = float(v)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


def _reclassify_floor_bounce(evt: str, x: float, y: float) -> str:
    """If a floor_bounce is very close to a wall or net, reclassify it."""
    if evt != "floor_bounce":
        return evt
    if abs(y - 10.0) < 0.7:
        return "net_hit"
    if x < 0.5:
        return "wall_X0"
    if x > 9.5:
        return "wall_X10"
    if y < 0.5:
        return "wall_Y0"
    if y > 19.5:
        return "wall_Y20"
    return evt


def _fmt_time(seconds: float) -> str:
    """Format seconds as MM:SS."""
    m = int(seconds) // 60
    s = int(seconds) % 60
    return f"{m}:{s:02d}"


def _fmt_time_tick(seconds: float) -> str:
    """Format seconds as M' label."""
    m = int(seconds // 60)
    s = int(seconds) % 60
    if s == 0:
        return f"{m}'"
    return f"{m}'{s:02d}"


def _is_fond(y: float, team: str) -> bool:
    """Is the player in the back of the court?"""
    if team == "A":
        return y > 13.0
    return y < 7.0


def _is_filet(y: float, team: str) -> bool:
    if team == "A":
        return y < 7.0
    return y > 13.0


def _y_to_zone(y: float, team: str) -> float:
    """Map y coordinate to zone 0–3 (0=fond, 1.5=mi-court, 3=filet)."""
    if team == "A":
        # Team A: y=0 back wall (fond), y=10 net (filet)
        zone = y / 10.0 * 3.0
    else:
        # Team B: y=20 back wall (fond), y=10 net (filet)
        zone = (20.0 - y) / 10.0 * 3.0
    return max(0.0, min(3.0, zone))


def _mark_in_rally(hits: pd.DataFrame, serves_all: pd.DataFrame | None) -> pd.DataFrame:
    """Mark each row with in_rally=True/False based on serve-to-serve windows.

    Within each window (serve frame → next serve frame), we walk forward through
    events.  Once a *terminal* event fires the point is over and every subsequent
    player_hit before the next serve is out-of-rally.

    Terminal events (point-ending):
      - net_hit              ball hit the net (fault)
      - double floor_bounce  two floor_bounce without a player_hit between = double bounce
      - ball_out             ball left the court

    Note: wall_* events are NOT terminal — in padel, the ball bouncing off
    walls/glass is normal play.
    """
    hits = hits.copy()
    hits["in_rally"] = True

    if serves_all is None or serves_all.empty:
        return hits

    match_serves = serves_all[serves_all["phase"] == "match"].copy()
    if match_serves.empty:
        return hits

    serve_frames = sorted(
        match_serves["frame_hit"].dropna().astype(float).astype(int).unique()
    )
    if not serve_frames:
        return hits

    max_frame = int(hits["frame"].max()) if "frame" in hits.columns else 999999
    windows = []
    for i, sf in enumerate(serve_frames):
        ef = serve_frames[i + 1] - 1 if i + 1 < len(serve_frames) else max_frame
        windows.append((sf, ef))

    for start_f, end_f in windows:
        window = hits[(hits["frame"] >= start_f) & (hits["frame"] <= end_f)]
        if window.empty:
            continue

        point_over = False
        bounce_count = 0
        for idx in window.index:
            ev = str(window.at[idx, "event"])

            if point_over:
                if ev == "player_hit":
                    hits.at[idx, "in_rally"] = False
                continue

            if ev == "net_hit":
                point_over = True
            elif ev == "ball_out":
                point_over = True
            elif ev == "floor_bounce":
                bounce_count += 1
                if bounce_count >= 2:
                    point_over = True
            elif ev == "player_hit":
                bounce_count = 0

    return hits


# ===================================================================
# Data loading helpers
# ===================================================================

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


def load_csvs(data_dir: str) -> dict[str, pd.DataFrame]:
    """Load CSVs from *data_dir* using column-based detection.

    Each CSV is read, its columns are normalized via COLUMN_ALIASES,
    then matched to a CSV type by its column signature.
    Falls back to filename-based matching for unrecognized files.
    """
    import os
    import re

    mapping: dict[str, pd.DataFrame | None] = {
        "players_heatmap_cells": None,
        "players_frames": None,
        "hits_events": None,
        "ball3d_xyz": None,
        "all_events": None,
        "rallies_selected": None,
        "hits_rich": None,
        "net_passes": None,
        "player_hand": None,
        "players_stats": None,
        "serves_selected": None,
        "serves_all": None,
    }

    csv_files: list[tuple[str, str]] = []
    for root, _dirs, files in os.walk(data_dir):
        for fname in sorted(files):
            if not fname.endswith(".csv"):
                continue
            csv_files.append((os.path.join(root, fname), fname))

    # Phase 1: filename-based matching (handles well-named files)
    unmatched_p1: list[tuple[str, str]] = []
    for fpath, fname in csv_files:
        low = fname.lower().replace(" ", "").replace("(", "").replace(")", "")
        low = re.sub(r'[\d]+\.csv$', '.csv', low)
        matched = False
        for key in mapping:
            if mapping[key] is not None:
                continue
            if key == "hits_rich":
                if "hits" in low and "events" not in low and "candidates" not in low and "audio" not in low:
                    mapping[key] = _normalize_columns(pd.read_csv(fpath))
                    matched = True
                continue
            if key == "serves_selected":
                if "serves" in low and "selected" in low:
                    mapping[key] = _normalize_columns(pd.read_csv(fpath))
                    matched = True
                continue
            if key == "serves_all":
                if "serves" in low and ("all" in low or "fused" in low):
                    mapping[key] = _normalize_columns(pd.read_csv(fpath))
                    matched = True
                continue
            if key == "net_passes":
                if "net" in low and "pass" in low:
                    mapping[key] = _normalize_columns(pd.read_csv(fpath))
                    matched = True
                continue
            if key == "player_hand":
                if "player" in low and "hand" in low:
                    mapping[key] = _normalize_columns(pd.read_csv(fpath))
                    matched = True
                continue
            if key == "players_stats":
                if "players" in low and "stats" in low:
                    mapping[key] = _normalize_columns(pd.read_csv(fpath))
                    matched = True
                continue
            parts = key.split("_")
            if all(p in low for p in parts):
                mapping[key] = _normalize_columns(pd.read_csv(fpath))
                matched = True
                break
        if not matched:
            unmatched_p1.append((fpath, fname))

    # Phase 2: column-based detection for misnamed/unknown files
    for fpath, fname in unmatched_p1:
        try:
            df = pd.read_csv(fpath, nrows=0)
        except Exception:
            continue
        cols_raw = set(df.columns)
        detected = _detect_csv_type(cols_raw)
        if detected is None:
            norm_df = _normalize_columns(df)
            cols_norm = set(norm_df.columns)
            detected = _detect_csv_type(cols_norm)
        if detected and mapping.get(detected) is None:
            full_df = pd.read_csv(fpath)
            mapping[detected] = _normalize_columns(full_df)

    return mapping


# ===================================================================
# POSITION metrics
# ===================================================================

def compute_position(
    pf: pd.DataFrame,
    hits: pd.DataFrame,
    heatmap: pd.DataFrame | None,
    player: str,
) -> dict:
    team = PLAYER_TEAM[player]
    pdf = pf[pf["player"] == player].copy()
    pdf["speed_ms"] = pd.to_numeric(pdf["speed_ms"], errors="coerce")

    # --- distance ---
    speeds = pdf["speed_ms"].fillna(0.0).values
    distance_m = float(np.sum(speeds * DT))
    distance_km = round(distance_m / 1000.0, 2)

    # --- speed ---
    valid_speed = pdf.loc[pdf["speed_ms"].notna() & (pdf["speed_ms"] > 0), "speed_ms"]
    speed_max_kmh = round(float(valid_speed.max()) * 3.6, 1) if len(valid_speed) else 0.0
    in_play_speed = pdf.loc[
        (pdf["in_play"] == True) & pdf["speed_ms"].notna() & (pdf["speed_ms"] > 0),
        "speed_ms",
    ]
    speed_avg_kmh = round(float(in_play_speed.mean()) * 3.6, 1) if len(in_play_speed) else 0.0

    # --- surface coverage ---
    if heatmap is not None and not heatmap.empty:
        hm_player = heatmap[heatmap["player"] == player]
        filled = len(hm_player[hm_player["seconds"] > 0.5])
        total = len(hm_player) if len(hm_player) > 0 else 1
        surface_pct = round(filled / total * 100, 1)
    else:
        surface_pct = _compute_surface_grid(pdf)

    # --- distance to net ---
    in_play_rows = pdf[pdf["in_play"] == True]
    if len(in_play_rows):
        dist_net = round(float(in_play_rows["y_m"].apply(lambda y: abs(y - NET_Y)).mean()), 1)
    else:
        dist_net = 10.0

    # --- position timeline ---
    timeline = _position_timeline(pdf, team)

    # --- shot status ---
    shot_status = _shot_status(hits, player)

    # --- valid vs faults ---
    valid_pct = _valid_pct(hits, player)

    in_rally_mask = hits.get("in_rally", True)
    total_shots = len(hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ])

    # --- court coverage (vertical / horizontal) ---
    # Higher coverage = player uses more of the court area effectively
    if len(in_play_rows):
        y_std = float(in_play_rows["y_m"].std())
        x_std = float(in_play_rows["x_m"].std())
        # Map std to coverage %: ~2m std = 50%, ~4m std = 80%, cap at ~95%
        vertical_coverage = round(min(95.0, max(10.0, y_std / 7.0 * 100)), 1)
        horizontal_coverage = round(min(95.0, max(10.0, x_std / 3.0 * 100)), 1)
    else:
        vertical_coverage = 0.0
        horizontal_coverage = 0.0
    coverage = {"vertical_pct": vertical_coverage, "horizontal_pct": horizontal_coverage}

    # --- zone distribution (% of in-play time in each zone) ---
    zones = {"attack_pct": 0, "defense_pct": 0, "transition_pct": 0}
    if len(in_play_rows):
        ys = in_play_rows["y_m"].values
        n_frames = len(ys)
        if team == "A":
            # Team A plays y=0..10, net at y=10
            defense = np.sum(ys < 4.0)
            transition = np.sum((ys >= 4.0) & (ys < 7.0))
            attack = np.sum(ys >= 7.0)
        else:
            # Team B plays y=10..20, net at y=10
            defense = np.sum(ys > 16.0)
            transition = np.sum((ys > 13.0) & (ys <= 16.0))
            attack = np.sum(ys <= 13.0)
        zones = {
            "attack_pct": round(float(attack) / n_frames * 100, 1),
            "defense_pct": round(float(defense) / n_frames * 100, 1),
            "transition_pct": round(float(transition) / n_frames * 100, 1),
        }

    # --- highlight ---
    is_net = dist_net < 5.0
    is_mid = 5.0 <= dist_net < 7.0
    if is_net:
        highlight = "Forte présence offensive au filet avec des transitions rapides"
    elif is_mid:
        highlight = "Excellente couverture en zone de transition et bandejas régulières"
    else:
        highlight = "Position de fond de court solide, bonne couverture défensive"

    return {
        "distance_km": distance_km,
        "speed_max_kmh": speed_max_kmh,
        "speed_avg_kmh": speed_avg_kmh,
        "surface_pct": surface_pct,
        "dist_to_net_m": dist_net,
        "timeline": timeline,
        "total_shots": total_shots,
        "shot_status": shot_status,
        "valid_pct": valid_pct,
        "performance_score": 0,
        "highlight": highlight,
        "coverage": coverage,
        "zones": zones,
    }


def _compute_surface_grid(pdf: pd.DataFrame) -> float:
    """Compute surface coverage from raw positions (fallback)."""
    cell = 0.5
    xs = (pdf["x_m"] // cell).astype(int)
    ys = (pdf["y_m"] // cell).astype(int)
    unique_cells = set(zip(xs, ys))
    total_cells = int(COURT_WIDTH / cell) * int(COURT_LENGTH / cell / 2)  # half court
    if total_cells == 0:
        return 0.0
    return round(len(unique_cells) / total_cells * 100, 1)


def _position_timeline(pdf: pd.DataFrame, team: str) -> list[dict]:
    """Resample player Y into zones every 30 s."""
    if pdf.empty:
        return []
    pdf = pdf.copy()
    pdf["t"] = pd.to_numeric(pdf["t"], errors="coerce")
    max_t = pdf["t"].max()
    step = 30.0
    points = []
    for t0 in np.arange(0, max_t + step, step):
        chunk = pdf[(pdf["t"] >= t0) & (pdf["t"] < t0 + step)]
        if chunk.empty:
            continue
        avg_y = chunk["y_m"].mean()
        zone = _y_to_zone(avg_y, team)
        points.append({"time": _fmt_time_tick(t0), "zone": round(zone, 1)})
    return points


def _shot_status(hits: pd.DataFrame, player: str) -> dict:
    """Classify each player_hit by the landing event (skip net_crossings)."""
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ].copy()
    counts = {"rebond_sol": 0, "retour_direct": 0, "balle_au_filet": 0, "directe_vitre": 0}

    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        # Walk forward to find the landing event (skip net_crossings)
        classified = False
        for fwd in range(1, min(len(hits) - pos, 15)):
            nxt = hits.iloc[pos + fwd]
            ev = nxt["event"]
            if ev == "net_crossing":
                continue  # skip — the ball is in transit
            elif ev == "floor_bounce":
                real_ev = _reclassify_floor_bounce(
                    ev, _safe_float(nxt.get("X")), _safe_float(nxt.get("Y")))
                if real_ev.startswith("wall_"):
                    counts["directe_vitre"] += 1
                elif real_ev == "net_hit":
                    counts["balle_au_filet"] += 1
                else:
                    counts["rebond_sol"] += 1
                classified = True
                break
            elif ev == "net_hit":
                counts["balle_au_filet"] += 1
                classified = True
                break
            elif ev.startswith("wall_"):
                counts["directe_vitre"] += 1
                classified = True
                break
            elif ev == "player_hit":
                # Opponent returned directly (volley)
                counts["retour_direct"] += 1
                classified = True
                break
        if not classified:
            counts["rebond_sol"] += 1  # default

    total = sum(counts.values()) or 1
    return {k: round(v / total * 100) for k, v in counts.items()}


def _valid_pct(hits: pd.DataFrame, player: str) -> int:
    """Percentage of valid shots (not faults).

    A fault is: net_hit, floor_bounce at the net, or floor_bounce out of bounds.
    Uses same walk-forward logic as _shot_status (skipping net_crossings).
    """
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]
    if player_hits.empty:
        return 0

    faults = 0
    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        for fwd in range(1, min(len(hits) - pos, 15)):
            nxt = hits.iloc[pos + fwd]
            ev = nxt["event"]
            if ev == "net_crossing":
                continue
            elif ev == "net_hit":
                faults += 1
                break
            elif ev == "floor_bounce":
                y = _safe_float(nxt.get("Y"))
                x = _safe_float(nxt.get("X"))
                if abs(y - 10.0) < 0.7:
                    faults += 1
                elif x < 0 or x > COURT_WIDTH or y < 0 or y > COURT_LENGTH:
                    faults += 1
                break
            else:
                break

    total = len(player_hits)
    return round((total - faults) / total * 100) if total else 0


def _performance_score(
    total_shots: int,
    surface: float,
    max_speed: float,
    valid_pct: int,
    match_max: dict,
) -> int:
    """Composite performance score 0-100, normalized against match maximums."""
    shots_norm = total_shots / match_max["shots"] if match_max["shots"] else 0
    coverage_norm = surface / match_max["coverage"] if match_max["coverage"] else 0
    speed_norm = max_speed / match_max["speed"] if match_max["speed"] else 0
    valid_norm = valid_pct / 100.0

    score = (
        0.30 * shots_norm
        + 0.25 * coverage_norm
        + 0.25 * speed_norm
        + 0.20 * valid_norm
    )
    return max(0, min(100, round(score * 100)))


# ===================================================================
# INTENSITY metrics
# ===================================================================

def compute_intensity(
    pf: pd.DataFrame,
    rallies: pd.DataFrame,
    player: str,
    weight_kg: float = DEFAULT_WEIGHT_KG,
) -> dict:
    pdf = pf[pf["player"] == player].copy()
    pdf["speed_ms"] = pd.to_numeric(pdf["speed_ms"], errors="coerce")
    pdf["t"] = pd.to_numeric(pdf["t"], errors="coerce")

    speeds = pdf["speed_ms"].fillna(0.0).values

    # --- intensity distribution ---
    total = len(speeds) or 1
    low = int(np.sum(speeds < INTENSITY_LOW))
    high = int(np.sum(speeds > INTENSITY_HIGH))
    med = total - low - high
    dist = {
        "faible": round(low / total * 100),
        "moyen": round(med / total * 100),
        "eleve": round(high / total * 100),
    }

    # --- sprints ---
    sprints_data = _detect_sprints(pdf)

    # --- effective time (computed before player_load which needs it) ---
    if rallies is not None and not rallies.empty:
        rallies = rallies.copy()
        rallies["duration_s"] = pd.to_numeric(rallies["duration_s"], errors="coerce")
        effective_s = float(rallies["duration_s"].sum())
    else:
        effective_s = 0.0
    total_s = float(pdf["t"].max()) if len(pdf) else 0.0
    effective_min = round(effective_s / 60.0)
    total_min = round(total_s / 60.0)

    # --- player load ---
    # Raw: sum of absolute speed changes. Normalize to ~200-350 range for typical padel.
    in_play = pdf[pdf["in_play"] == True]["speed_ms"].fillna(0.0).values
    diffs = np.abs(np.diff(in_play))
    raw_load = float(np.sum(diffs))
    play_minutes = len(in_play) * DT / 60.0 if len(in_play) > 0 else 1.0
    # Normalize: raw_load scaled to ~200-350 range for a typical match
    # Raw load for 16 min is ~5000, for 50 min effective it would be ~15000
    # Target: 250 for average intensity → scale factor = 250 / (raw/play_min * eff_min)
    load_per_min = raw_load / play_minutes if play_minutes > 0 else 0
    player_load = round(load_per_min * 0.8, 1)  # ~0.8 gives ~200-350 range
    player_load = max(0.0, min(500.0, player_load))

    # --- calories ---
    effective_hours = effective_s / 3600.0
    calories = round(MET_PADEL * weight_kg * effective_hours)

    # --- recovery ---
    if player_load < 200:
        recovery = "24-36"
    elif player_load < 300:
        recovery = "36-48"
    else:
        recovery = "48-72"

    # --- acceleration timeline ---
    accel_timeline, peak_accel, peak_decel = _acceleration_timeline(pdf)

    # --- intensity score ---
    sprint_ratio = min(sprints_data["count"] / 30.0, 1.0)
    accel_intensity = min(abs(peak_accel.get("value", 0)) / 5.0, 1.0)
    active_ratio = effective_s / total_s if total_s > 0 else 0.5
    intensity_score = round(
        (0.3 * sprint_ratio + 0.3 * accel_intensity + 0.4 * active_ratio) * 100
    )
    intensity_score = max(0, min(100, intensity_score))

    return {
        "score": intensity_score,
        "distribution": dist,
        "sprints": {
            "count": sprints_data["count"],
            "distance_m": sprints_data["distance_m"],
            "max_speed_kmh": sprints_data["max_speed_kmh"],
        },
        "sprint_distribution": sprints_data["duration_split"],
        "player_load": player_load,
        "calories_kcal": calories,
        "effective_time_min": effective_min,
        "total_time_min": total_min,
        "recovery_hours": recovery,
        "acceleration_timeline": accel_timeline,
        "peak_accel": peak_accel,
        "peak_decel": peak_decel,
    }


def _detect_sprints(pdf: pd.DataFrame) -> dict:
    """Detect sprint sequences."""
    speeds = pdf["speed_ms"].fillna(0.0).values
    times = pdf["t"].fillna(0.0).values
    is_sprint = speeds > SPRINT_SPEED_THRESHOLD

    sprints = []
    start = None
    for i, s in enumerate(is_sprint):
        if s and start is None:
            start = i
        elif not s and start is not None:
            if i - start >= SPRINT_MIN_FRAMES:
                duration_s = (i - start) * DT
                dist = float(np.sum(speeds[start:i] * DT))
                max_v = float(np.max(speeds[start:i]))
                sprints.append({
                    "duration_s": round(duration_s, 2),
                    "distance_m": round(dist, 1),
                    "max_speed_ms": max_v,
                })
            start = None
    # handle trailing sprint
    if start is not None and len(speeds) - start >= SPRINT_MIN_FRAMES:
        dist = float(np.sum(speeds[start:] * DT))
        max_v = float(np.max(speeds[start:]))
        sprints.append({
            "duration_s": round((len(speeds) - start) * DT, 2),
            "distance_m": round(dist, 1),
            "max_speed_ms": max_v,
        })

    count = len(sprints)
    total_dist = round(sum(s["distance_m"] for s in sprints))
    max_speed = round(max((s["max_speed_ms"] for s in sprints), default=0) * 3.6, 1)

    short = sum(1 for s in sprints if s["duration_s"] <= 1.0)
    long_ = sum(1 for s in sprints if 1.0 < s["duration_s"] <= 3.0)

    return {
        "count": count,
        "distance_m": total_dist,
        "max_speed_kmh": max_speed,
        "duration_split": {
            "short_0_1s": round(short / count * 100) if count else 0,
            "long_1_3s": round(long_ / count * 100) if count else 0,
        },
    }


def _acceleration_timeline(pdf: pd.DataFrame) -> tuple[list[dict], dict, dict]:
    """Compute acceleration over time, smoothed."""
    speeds = pdf["speed_ms"].fillna(0.0).values
    times = pdf["t"].fillna(0.0).values

    if len(speeds) < 3:
        return [], {"value": 0, "time": "0:00"}, {"value": 0, "time": "0:00"}

    # Raw acceleration
    accel = np.diff(speeds) / DT  # m/s²

    # Smooth with rolling mean (window = 25 frames = 1 s)
    window = min(25, len(accel))
    if window > 1:
        kernel = np.ones(window) / window
        accel_smooth = np.convolve(accel, kernel, mode="same")
    else:
        accel_smooth = accel

    # Resample every 5 s
    max_t = times[-1] if len(times) else 0
    step = 5.0
    timeline = []
    for t0 in np.arange(0, max_t + step, step):
        mask = (times[:-1] >= t0) & (times[:-1] < t0 + step)
        if not np.any(mask):
            continue
        chunk = accel_smooth[mask]
        pos = float(np.mean(chunk[chunk > 0])) if np.any(chunk > 0) else 0.0
        neg = float(np.mean(chunk[chunk < 0])) if np.any(chunk < 0) else 0.0
        timeline.append({
            "time": _fmt_time_tick(t0),
            "acc": round(pos, 2),
            "dec": round(neg, 2),
        })

    # Peaks
    peak_acc_idx = int(np.argmax(accel_smooth))
    peak_dec_idx = int(np.argmin(accel_smooth))
    peak_accel = {
        "value": round(float(accel_smooth[peak_acc_idx]), 1),
        "time": _fmt_time(times[peak_acc_idx]),
    }
    peak_decel = {
        "value": round(float(accel_smooth[peak_dec_idx]), 1),
        "time": _fmt_time(times[peak_dec_idx]),
    }

    # Downsample timeline for frontend (max ~20 points)
    if len(timeline) > 20:
        step_idx = max(1, len(timeline) // 20)
        timeline = timeline[::step_idx]

    return timeline, peak_accel, peak_decel


# ===================================================================
# SHOTS metrics
# ===================================================================

def compute_shots(
    hits: pd.DataFrame,
    player: str,
) -> dict:
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ].copy()

    total = len(player_hits)

    # --- by type (stroke column) ---
    has_strokes = player_hits["stroke"].notna() & (player_hits["stroke"] != "")
    if has_strokes.any():
        by_type = player_hits.loc[has_strokes, "stroke"].value_counts().to_dict()
    else:
        by_type = None  # classification not done yet

    # --- speed ---
    out_speeds = pd.to_numeric(player_hits["speed_out_ms"], errors="coerce").dropna()
    if len(out_speeds):
        speed_avg = round(float(out_speeds.mean()) * 3.6, 1)
        speed_max = round(float(out_speeds.max()) * 3.6, 1)
    else:
        speed_avg = 0.0
        speed_max = 0.0

    # --- reaction time ---
    reaction_times = _reaction_times(hits, player)
    if reaction_times:
        reaction_avg = round(np.mean(reaction_times), 2)
        reaction_min = round(np.min(reaction_times), 2)
    else:
        reaction_avg = 0.0
        reaction_min = 0.0

    # --- trajectories ---
    trajectories = _trajectories(hits, player)
    fault_count = sum(1 for t in trajectories if t.get("is_fault"))
    fault_pct = round(fault_count / total * 100, 1) if total else 0.0

    # --- target map ---
    target_map = _target_map(hits, player)

    # --- best shots ---
    best_shots = _best_shots(hits, player)

    # --- possession (player hits vs team hits) ---
    team = PLAYER_TEAM[player]
    team_players = TEAM_PLAYERS[team]
    team_hits_total = len(hits[
        (hits["event"] == "player_hit") & (hits["player"].isin(team_players))
        & (in_rally_mask == True)  # noqa: E712
    ])
    possession_pct = round(total / team_hits_total * 100, 1) if team_hits_total else 0.0

    # --- hit aiming (from target_map X positions) ---
    if target_map:
        drive = sum(1 for t in target_map if t["x"] > 6.5)
        backhand = sum(1 for t in target_map if t["x"] < 3.5)
        center = len(target_map) - drive - backhand
        n = len(target_map)
        hit_aiming = {
            "drive_side_pct": round(drive / n * 100, 1),
            "backhand_side_pct": round(backhand / n * 100, 1),
            "center_pct": round(center / n * 100, 1),
        }
    else:
        hit_aiming = {"drive_side_pct": 0, "backhand_side_pct": 0, "center_pct": 0}

    # --- average height over net (from net_crossing after each player hit) ---
    clearances = []
    for idx in player_hits.index:
        pos_idx = hits.index.get_loc(idx)
        for fwd in range(1, min(len(hits) - pos_idx, 5)):
            nxt = hits.iloc[pos_idx + fwd]
            if nxt["event"] == "net_crossing":
                c = _safe_float(nxt.get("clearance_over_net_m"))
                if c > 0:
                    clearances.append(c)
                break
            elif nxt["event"] == "player_hit":
                break
    avg_height_over_net = round(float(np.mean(clearances)), 2) if clearances else 0.0

    # --- speed by stroke type ---
    speed_by_type = {}
    if by_type:
        for stroke_name in by_type:
            stroke_rows = player_hits[player_hits["stroke"] == stroke_name]
            sp = pd.to_numeric(stroke_rows["speed_out_ms"], errors="coerce").dropna()
            if len(sp):
                speed_by_type[stroke_name] = round(float(sp.mean()) * 3.6, 1)

    return {
        "total": total,
        "by_type": by_type,
        "speed_avg_kmh": speed_avg,
        "speed_max_kmh": speed_max,
        "reaction_avg_s": reaction_avg,
        "reaction_min_s": reaction_min,
        "trajectories": trajectories,
        "target_map": target_map,
        "best_shots": best_shots,
        "possession_pct": possession_pct,
        "hit_aiming": hit_aiming,
        "avg_height_over_net": avg_height_over_net,
        "speed_by_type": speed_by_type if speed_by_type else None,
        "fault_count": fault_count,
        "fault_pct": fault_pct,
    }


def _reaction_times(hits: pd.DataFrame, player: str) -> list[float]:
    """Time between previous event (opponent bounce/crossing) and player hit."""
    team = PLAYER_TEAM[player]
    opponent_team = "B" if team == "A" else "A"
    opponent_players = TEAM_PLAYERS[opponent_team]

    times = []
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]

    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        t_hit = _safe_float(hits.iloc[pos]["t_s"])
        # Walk backwards to find previous relevant event
        for back in range(1, min(pos + 1, 20)):
            prev = hits.iloc[pos - back]
            prev_ev = prev["event"]
            if prev_ev in ("floor_bounce", "net_crossing"):
                dt = t_hit - _safe_float(prev["t_s"])
                if 0 < dt < 5.0:  # sanity
                    times.append(dt)
                break
            elif prev_ev == "player_hit":
                break  # reached another hit, stop
    return times


def _trajectories(hits: pd.DataFrame, player: str) -> list[dict]:
    """Extract trajectory segments for each player hit."""
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]
    all_player_hit_indices = set(
        hits[hits["event"] == "player_hit"].index.tolist()
    )
    trajs = []
    has_player_pos = "player_X" in hits.columns and "player_Y" in hits.columns
    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        row = hits.iloc[pos]
        raw_bx = row.get("X")
        raw_by = row.get("Y")
        sx = _safe_float(raw_bx)
        sy = _safe_float(raw_by)
        if has_player_pos and (pd.isna(raw_bx) or (sx == 0 and sy == 0)):
            sx = _safe_float(row.get("player_X"))
            sy = _safe_float(row.get("player_Y"))
        t_s = _safe_float(row.get("t_s"))
        speed = _safe_float(row.get("speed_out_ms")) * 3.6

        # Find real endpoint: skip net_crossing to reach floor_bounce/wall/net_hit/player_hit
        end_events = ("floor_bounce", "wall_Y0", "wall_Y20", "wall_X0", "wall_X10",
                       "net_hit", "player_hit")
        ex, ey, evt_type = None, None, None
        for fwd in range(1, min(len(hits) - pos, 15)):
            candidate = hits.iloc[pos + fwd]
            if candidate["event"] in end_events:
                ex = _safe_float(candidate.get("X"))
                ey = _safe_float(candidate.get("Y"))
                evt_type = _reclassify_floor_bounce(candidate["event"], ex, ey)
                break
        if ex is None:
            nxt = hits.iloc[pos + 1] if pos + 1 < len(hits) else None
            if nxt is None:
                continue
            ex = _safe_float(nxt.get("X"))
            ey = _safe_float(nxt.get("Y"))
            evt_type = _reclassify_floor_bounce(nxt["event"], ex, ey)

        # Check if net_crossing occurs before next player_hit
        is_fault = True
        for fwd in range(1, min(len(hits) - pos, 15)):
            nxt_ev = hits.iloc[pos + fwd]
            if nxt_ev["event"] == "net_crossing":
                is_fault = False
                break
            if hits.index[pos + fwd] in all_player_hit_indices:
                break

        # Cross-check: if endpoint is on opposite side of the net, ball crossed it
        # (exclude net_hit — ball hit the net, always a fault)
        net_y = 10.0
        if is_fault and evt_type != "net_hit" and sy is not None and ey is not None:
            if (sy < net_y and ey > net_y) or (sy > net_y and ey < net_y):
                is_fault = False

        if sx == 0 and sy == 0:
            continue
        trajs.append({
            "startX": round(sx, 2),
            "startY": round(sy, 2),
            "endX": round(ex, 2),
            "endY": round(ey, 2),
            "type": evt_type,
            "speed_kmh": round(speed, 1),
            "is_fault": is_fault,
            "t_s": round(t_s, 2),
        })
    return trajs


def _target_map(hits: pd.DataFrame, player: str) -> list[dict]:
    """Where each shot lands."""
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]
    all_player_hit_indices = set(
        hits[hits["event"] == "player_hit"].index.tolist()
    )
    targets = []
    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        row = hits.iloc[pos]
        sy = _safe_float(row.get("Y"))
        is_fault = True
        for chk in range(1, min(len(hits) - pos, 15)):
            chk_ev = hits.iloc[pos + chk]
            if chk_ev["event"] == "net_crossing":
                is_fault = False
                break
            if hits.index[pos + chk] in all_player_hit_indices:
                break
        for fwd in range(1, min(len(hits) - pos, 10)):
            nxt = hits.iloc[pos + fwd]
            if nxt["event"] in ("floor_bounce", "wall_Y0", "wall_Y20", "wall_X0", "wall_X10", "net_hit"):
                x = max(0.3, min(9.7, round(_safe_float(nxt.get("X")), 2)))
                y = max(0.3, min(19.7, round(_safe_float(nxt.get("Y")), 2)))
                evt = _reclassify_floor_bounce(
                    nxt["event"], _safe_float(nxt.get("X")), _safe_float(nxt.get("Y")))
                # Cross-check: endpoint on opposite side means ball crossed net
                # (exclude net_hit — ball hit the net, always a fault)
                net_y = 10.0
                if is_fault and evt != "net_hit" and sy is not None:
                    if (sy < net_y and y > net_y) or (sy > net_y and y < net_y):
                        is_fault = False
                targets.append({"x": x, "y": y, "type": evt, "is_fault": is_fault})
                break
            elif nxt["event"] == "player_hit":
                x = max(0.3, min(9.7, round(_safe_float(nxt.get("X")), 2)))
                y = max(0.3, min(19.7, round(_safe_float(nxt.get("Y")), 2)))
                if is_fault and sy is not None:
                    net_y = 10.0
                    if (sy < net_y and y > net_y) or (sy > net_y and y < net_y):
                        is_fault = False
                targets.append({"x": x, "y": y, "type": "player_hit", "is_fault": is_fault})
                break
    return targets


def _best_shots(hits: pd.DataFrame, player: str) -> list[dict]:
    """Top 5 shots by speed."""
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ].copy()
    player_hits["speed_out_ms"] = pd.to_numeric(player_hits["speed_out_ms"], errors="coerce")
    top = player_hits.nlargest(5, "speed_out_ms")

    best = []
    for rank, (_, row) in enumerate(top.iterrows(), 1):
        speed = _safe_float(row.get("speed_out_ms")) * 3.6
        t = _safe_float(row.get("t_s"))
        # Determine shot description from context
        pos = hits.index.get_loc(row.name)
        next_ev = hits.iloc[pos + 1]["event"] if pos + 1 < len(hits) else "unknown"

        # Simple name generation
        if next_ev == "floor_bounce":
            name = "Frappe puissante au sol"
        elif next_ev == "net_crossing":
            name = "Passing croisé"
        elif next_ev.startswith("wall_"):
            name = "Frappe en vitre"
        elif next_ev == "net_hit":
            name = "Tentative au filet"
        else:
            name = "Coup rapide"

        best.append({
            "rank": rank,
            "name": name,
            "speed_kmh": round(speed, 1),
            "time": _fmt_time(t),
            "description": f"{name} à {round(speed)} km/h",
        })
    return best


# ===================================================================
# TEAM metrics
# ===================================================================

def compute_team(
    pf: pd.DataFrame,
    hits: pd.DataFrame,
    rallies: pd.DataFrame,
    team: str,
) -> dict:
    p1, p2 = TEAM_PLAYERS[team]

    # Merge the two players by frame
    df1 = pf[pf["player"] == p1][["frame", "x_m", "y_m", "speed_ms", "in_play"]].set_index("frame")
    df2 = pf[pf["player"] == p2][["frame", "x_m", "y_m", "speed_ms", "in_play"]].set_index("frame")
    merged = df1.join(df2, lsuffix="_1", rsuffix="_2", how="inner")

    if merged.empty:
        return _empty_team(p1, p2)

    # Partner distance
    dx = merged["x_m_1"] - merged["x_m_2"]
    dy = merged["y_m_1"] - merged["y_m_2"]
    dist = np.sqrt(dx ** 2 + dy ** 2)

    avg_dist = round(float(dist.mean()), 1)

    # Sync score = % in optimal band
    in_band = ((dist >= PARTNER_DIST_MIN) & (dist <= PARTNER_DIST_MAX)).mean()
    sync_score = round(float(in_band) * 100)

    # Zone distribution
    too_close = round(float((dist < PARTNER_DIST_MIN).mean()) * 100)
    too_far = round(float((dist > PARTNER_DIST_MAX).mean()) * 100)
    optimal = 100 - too_close - too_far

    # Formation — Team A plays y=0..10 (fond=y<4, filet=y>7)
    #             Team B plays y=10..20 (fond=y>16, filet=y<13)
    if team == "A":
        both_fond = (merged["y_m_1"] < 4) & (merged["y_m_2"] < 4)
        at_least_one_filet = (merged["y_m_1"] > 7) | (merged["y_m_2"] > 7)
    else:
        both_fond = (merged["y_m_1"] > 16) & (merged["y_m_2"] > 16)
        at_least_one_filet = (merged["y_m_1"] < 13) | (merged["y_m_2"] < 13)

    def_pct = round(float(both_fond.mean()) * 100)
    off_pct = round(float(at_least_one_filet.mean()) * 100)

    # Distance timeline (every 15s)
    pf_sorted = pf.sort_values("frame")
    times_1 = pf_sorted[pf_sorted["player"] == p1][["frame", "t"]].set_index("frame")
    merged_with_t = merged.join(times_1, how="left")
    merged_with_t["t"] = pd.to_numeric(merged_with_t["t"], errors="coerce")
    merged_with_t["dist"] = dist.values

    max_t = merged_with_t["t"].max()
    step = 15.0
    dist_timeline = []
    for t0 in np.arange(0, max_t + step, step):
        chunk = merged_with_t[(merged_with_t["t"] >= t0) & (merged_with_t["t"] < t0 + step)]
        if chunk.empty:
            continue
        dist_timeline.append({
            "time": _fmt_time_tick(t0),
            "distance": round(float(chunk["dist"].mean()), 1),
        })

    # Downsample for frontend
    if len(dist_timeline) > 20:
        step_idx = max(1, len(dist_timeline) // 20)
        dist_timeline = dist_timeline[::step_idx]

    # Effort split
    effort = _effort_split(pf, hits, p1, p2)

    # Advice
    advice = _partner_advice(sync_score, effort, def_pct, off_pct)

    return {
        "sync_score": sync_score,
        "avg_distance_m": avg_dist,
        "formation_def_pct": def_pct,
        "formation_off_pct": off_pct,
        "distance_timeline": dist_timeline,
        "zone_distribution": {
            "optimal_5_7m": optimal,
            "too_far_7m": too_far,
            "too_close_5m": too_close,
        },
        "effort_split": effort["overall"],
        "effort_details": effort["details"],
        "advice": advice,
    }


def _empty_team(p1: str, p2: str) -> dict:
    return {
        "sync_score": 0,
        "avg_distance_m": 0,
        "formation_def_pct": 0,
        "formation_off_pct": 0,
        "distance_timeline": [],
        "zone_distribution": {"optimal_5_7m": 0, "too_far_7m": 0, "too_close_5m": 0},
        "effort_split": {p1: 50, p2: 50},
        "effort_details": {
            "frappes": {p1: 50, p2: 50},
            "distance": {p1: 50, p2: 50},
            "sprints": {p1: 50, p2: 50},
        },
        "advice": "",
    }


def _effort_split(
    pf: pd.DataFrame,
    hits: pd.DataFrame,
    p1: str,
    p2: str,
) -> dict:
    # Shots (in-rally only)
    in_rally_mask = hits.get("in_rally", True)
    s1 = len(hits[(hits["event"] == "player_hit") & (hits["player"] == p1) & (in_rally_mask == True)])  # noqa: E712
    s2 = len(hits[(hits["event"] == "player_hit") & (hits["player"] == p2) & (in_rally_mask == True)])  # noqa: E712
    total_s = s1 + s2 or 1
    frappes = {p1: round(s1 / total_s * 100), p2: round(s2 / total_s * 100)}

    # Distance
    d1 = pf.loc[pf["player"] == p1, "speed_ms"].fillna(0).sum() * DT
    d2 = pf.loc[pf["player"] == p2, "speed_ms"].fillna(0).sum() * DT
    total_d = d1 + d2 or 1
    distance = {p1: round(d1 / total_d * 100), p2: round(d2 / total_d * 100)}

    # Sprints (simplified — count frames above threshold)
    sp1 = (pf.loc[pf["player"] == p1, "speed_ms"].fillna(0) > SPRINT_SPEED_THRESHOLD).sum()
    sp2 = (pf.loc[pf["player"] == p2, "speed_ms"].fillna(0) > SPRINT_SPEED_THRESHOLD).sum()
    total_sp = sp1 + sp2 or 1
    sprints = {p1: round(sp1 / total_sp * 100), p2: round(sp2 / total_sp * 100)}

    # Overall
    overall_1 = round((frappes[p1] + distance[p1] + sprints[p1]) / 3)
    overall_2 = 100 - overall_1

    return {
        "overall": {p1: overall_1, p2: overall_2},
        "details": {
            "frappes": frappes,
            "distance": distance,
            "sprints": sprints,
        },
    }


def _partner_advice(sync: int, effort: dict, def_pct: int, off_pct: int) -> str:
    tips = []
    if sync < 60:
        tips.append("Travaillez la coordination de déplacement : restez entre 5 et 7 m l'un de l'autre.")
    overall = effort.get("overall", {})
    vals = list(overall.values())
    if vals and max(vals) - min(vals) > 20:
        tips.append("Rééquilibrez les efforts : alternez les montées au filet.")
    if off_pct < 30:
        tips.append("Montez ensemble au filet après un bon lob pour couvrir l'espace central.")
    if def_pct > 70:
        tips.append("Cherchez plus de transitions vers le filet pour prendre l'initiative.")
    if not tips:
        tips.append("Bonne coordination ! Continuez à maintenir votre formation.")
    return " ".join(tips)


# ===================================================================
# CONTRIBUTION metrics
# ===================================================================

def compute_contribution(
    rallies: pd.DataFrame | None,
    hits: pd.DataFrame,
    player: str,
) -> dict:
    """Analyze each rally to compute positive/negative contribution and error types."""
    empty = {
        "positive_pct": 0.0,
        "negative_pct": 0.0,
        "how_you_lose": {
            "net_errors_pct": 0.0,
            "wall_errors_pct": 0.0,
            "opponent_winners_pct": 0.0,
        },
        "how_you_win": {
            "winners_pct": 0.0,
            "opponent_errors_pct": 0.0,
        },
        "points_played": 0,
    }
    if rallies is None or rallies.empty:
        return empty

    team = PLAYER_TEAM[player]
    team_players = TEAM_PLAYERS[team]
    opp_team = "B" if team == "A" else "A"

    all_hits = hits[hits["event"] == "player_hit"].copy()
    all_hits["frame"] = pd.to_numeric(all_hits["frame"], errors="coerce")

    positive = 0
    negative = 0
    net_errors = 0
    wall_errors = 0
    opp_winners = 0
    player_winners = 0
    opp_errors = 0
    total_rallies = 0

    for _, rally in rallies.iterrows():
        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        if sf == 0 and ef == 0:
            continue

        rally_hits = all_hits[(all_hits["frame"] >= sf) & (all_hits["frame"] <= ef)]
        if rally_hits.empty:
            continue
        total_rallies += 1

        last_hit = rally_hits.iloc[-1]
        last_hitter = last_hit["player"]
        last_hitter_team = PLAYER_TEAM.get(str(last_hitter), "")

        # Find the event right after the last hit
        last_hit_idx = hits.index.get_loc(last_hit.name)
        end_event = ""
        if last_hit_idx + 1 < len(hits):
            next_ev = hits.iloc[last_hit_idx + 1]
            end_event = str(next_ev.get("event", ""))

        if last_hitter_team == team:
            # Our team hit last → likely our error
            if last_hitter == player:
                negative += 1
                if end_event == "net_hit":
                    net_errors += 1
                elif end_event.startswith("wall_"):
                    wall_errors += 1
                else:
                    opp_winners += 1
        else:
            # Opponent hit last → positive for us
            positive += 1
            if end_event == "net_hit" or end_event.startswith("wall_"):
                opp_errors += 1
            else:
                player_winners += 1

    if total_rallies == 0:
        return empty

    # Points where this player was involved (team rallies)
    points_played = total_rallies

    return {
        "positive_pct": round(positive / total_rallies * 100, 1),
        "negative_pct": round(negative / total_rallies * 100, 1),
        "how_you_lose": {
            "net_errors_pct": round(net_errors / max(negative + (total_rallies - positive - negative), 1) * 100, 1),
            "wall_errors_pct": round(wall_errors / max(negative + (total_rallies - positive - negative), 1) * 100, 1),
            "opponent_winners_pct": round(opp_winners / max(negative + (total_rallies - positive - negative), 1) * 100, 1),
        },
        "how_you_win": {
            "winners_pct": round(player_winners / max(positive, 1) * 100, 1),
            "opponent_errors_pct": round(opp_errors / max(positive, 1) * 100, 1),
        },
        "points_played": points_played,
    }


# ===================================================================
# SERVE & RETURNS metrics
# ===================================================================

def compute_serve_returns(
    rallies: pd.DataFrame | None,
    hits: pd.DataFrame,
    player: str,
    player_frames: pd.DataFrame | None = None,
) -> dict:
    """Analyze serve and return metrics for a player."""
    empty = {
        "serve": {
            "total": 0,
            "avg_speed_kmh": 0.0,
            "max_speed_kmh": 0.0,
            "winners_pct": 0.0,
            "first_serve_pct": 0.0,
            "second_serve_count": 0,
            "faults_detected": 0,
            "aiming": {"t_pct": 0, "body_pct": 0, "wall_pct": 0},
        },
        "returns": {
            "total": 0,
            "errors_pct": 0.0,
            "types": {"flat_pct": 0, "short_lob_pct": 0, "long_lob_pct": 0},
        },
    }
    if rallies is None or rallies.empty:
        return empty

    all_events = hits.copy()
    all_events["frame"] = pd.to_numeric(all_events["frame"], errors="coerce")

    # ---- SERVE stats ----
    served_rallies = rallies[rallies["server"] == player]
    serve_total = len(served_rallies)
    serve_speeds = []
    serve_winners = 0
    aim_t = 0
    aim_body = 0
    aim_wall = 0

    for _, rally in served_rallies.iterrows():
        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        rally_events = all_events[(all_events["frame"] >= sf) & (all_events["frame"] <= ef)]

        player_hits_in_rally = rally_events[
            (rally_events["event"] == "player_hit") & (rally_events["player"] == player)
        ]
        if player_hits_in_rally.empty:
            continue

        # First hit by server = serve
        serve_hit = player_hits_in_rally.iloc[0]
        speed = _safe_float(serve_hit.get("speed_out_ms"))
        if speed > 0:
            serve_speeds.append(speed)

        # All hits in rally after serve
        all_rally_hits = rally_events[rally_events["event"] == "player_hit"]
        if len(all_rally_hits) <= 1:
            serve_winners += 1

        # Serve aiming: find first floor_bounce after serve
        serve_idx = rally_events.index.get_loc(serve_hit.name)
        for fwd in range(1, min(len(rally_events) - serve_idx, 10)):
            nxt = rally_events.iloc[serve_idx + fwd]
            if nxt["event"] == "floor_bounce":
                bx = _safe_float(nxt.get("X"))
                if 4.0 <= bx <= 6.0:
                    aim_t += 1
                elif bx < 1.0 or bx > 9.0:
                    aim_wall += 1
                else:
                    aim_body += 1
                break
            elif nxt["event"] == "player_hit":
                break

    serve_avg_speed = round(float(np.mean(serve_speeds)) * 3.6, 1) if serve_speeds else 0.0
    serve_max_speed = round(float(np.max(serve_speeds)) * 3.6, 1) if serve_speeds else 0.0
    aim_total = aim_t + aim_body + aim_wall

    # ---- 1st / 2nd serve detection (position-based) ----
    # Compare server X position between truly consecutive rallies by the
    # same server.  If the server stays on the same court side, an
    # unrecorded fault occurred and this rally is a 2nd serve.
    second_serve_count = 0
    second_serve_rallies: set[int] = set()
    if player_frames is not None and not player_frames.empty:
        pf_all = player_frames.copy()
        pf_all["frame"] = pd.to_numeric(pf_all["frame"], errors="coerce")
        prev_server = None
        prev_side = None
        for _, rally in rallies.sort_values("start_frame").iterrows():
            srv = rally["server"]
            sf = _safe_float(rally.get("start_frame"))
            nearby = pf_all[
                (pf_all["player"] == srv)
                & (pf_all["frame"] >= sf - 10)
                & (pf_all["frame"] <= sf + 10)
            ]
            if nearby.empty:
                prev_server = srv
                prev_side = None
                continue
            x = nearby.iloc[0]["x_m"]
            cur_side = "R" if x >= COURT_WIDTH / 2 else "L"
            if srv == player and srv == prev_server and prev_side is not None and cur_side == prev_side:
                second_serve_count += 1
                second_serve_rallies.add(int(rally.get("rally", -1)))
            prev_server = srv
            prev_side = cur_side

    faults_detected = second_serve_count
    total_attempts = serve_total + faults_detected
    first_serve_in = serve_total - second_serve_count
    first_serve_pct = round(first_serve_in / max(total_attempts, 1) * 100, 1)

    serve_data = {
        "total": serve_total,
        "avg_speed_kmh": serve_avg_speed,
        "max_speed_kmh": serve_max_speed,
        "winners_pct": round(serve_winners / max(serve_total, 1) * 100, 1),
        "first_serve_pct": first_serve_pct,
        "second_serve_count": second_serve_count,
        "faults_detected": faults_detected,
        "aiming": {
            "t_pct": round(aim_t / max(aim_total, 1) * 100, 1),
            "body_pct": round(aim_body / max(aim_total, 1) * 100, 1),
            "wall_pct": round(aim_wall / max(aim_total, 1) * 100, 1),
        },
    }

    # ---- RETURN stats ----
    team = PLAYER_TEAM[player]
    opp_team = "B" if team == "A" else "A"
    opp_served = rallies[rallies["server"].isin(TEAM_PLAYERS[opp_team])]
    return_total = 0
    return_errors = 0
    flat_returns = 0
    short_lob = 0
    long_lob = 0

    for _, rally in opp_served.iterrows():
        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        rally_events = all_events[(all_events["frame"] >= sf) & (all_events["frame"] <= ef)]

        player_hits_in_rally = rally_events[
            (rally_events["event"] == "player_hit") & (rally_events["player"] == player)
        ]
        if player_hits_in_rally.empty:
            continue

        return_hit = player_hits_in_rally.iloc[0]
        return_total += 1

        # Check clearance for lob detection
        clearance = _safe_float(return_hit.get("clearance_over_net_m"))
        if clearance > 2.0:
            # Lob — check distance (Y travel) for short vs long
            ret_idx = rally_events.index.get_loc(return_hit.name)
            landed_y = None
            for fwd in range(1, min(len(rally_events) - ret_idx, 10)):
                nxt = rally_events.iloc[ret_idx + fwd]
                if nxt["event"] == "floor_bounce":
                    landed_y = _safe_float(nxt.get("Y"))
                    break
                elif nxt["event"] == "player_hit":
                    break
            if landed_y is not None:
                dist_from_net = abs(landed_y - NET_Y)
                if dist_from_net > 5.0:
                    long_lob += 1
                else:
                    short_lob += 1
            else:
                short_lob += 1
        else:
            flat_returns += 1

        # Check if return resulted in error
        ret_idx = rally_events.index.get_loc(return_hit.name)
        if ret_idx + 1 < len(rally_events):
            next_ev = rally_events.iloc[ret_idx + 1]
            ev_type = str(next_ev.get("event", ""))
            if ev_type == "net_hit" or ev_type.startswith("wall_"):
                return_errors += 1

    ret_total_types = flat_returns + short_lob + long_lob
    return_data = {
        "total": return_total,
        "errors_pct": round(return_errors / max(return_total, 1) * 100, 1),
        "types": {
            "flat_pct": round(flat_returns / max(ret_total_types, 1) * 100, 1),
            "short_lob_pct": round(short_lob / max(ret_total_types, 1) * 100, 1),
            "long_lob_pct": round(long_lob / max(ret_total_types, 1) * 100, 1),
        },
    }

    return {"serve": serve_data, "returns": return_data}


# ===================================================================
# CROSS-CSV FUSION metrics
# ===================================================================

def compute_cross_csv(
    pf: pd.DataFrame,
    hits: pd.DataFrame,
    rallies: pd.DataFrame | None,
    ball: pd.DataFrame | None,
    player: str,
) -> dict:
    """Cross-CSV fusion analytics combining 2+ data sources."""
    result: dict[str, Any] = {}

    all_events = hits.copy()
    all_events["frame"] = pd.to_numeric(all_events["frame"], errors="coerce")
    team = PLAYER_TEAM[player]

    # ---- Reaction time (players_frames + hits_events) ----
    in_rally_mask = all_events.get("in_rally", True)
    opp_hits = all_events[
        (all_events["event"] == "player_hit")
        & (all_events["player"].notna())
        & (~all_events["player"].isin(TEAM_PLAYERS[team]))
        & (in_rally_mask == True)  # noqa: E712
    ].sort_values("frame")
    reaction_times: list[float] = []
    for _, h in opp_hits.iterrows():
        hf = h["frame"]
        after = pf[
            (pf["player"] == player)
            & (pf["frame"] >= hf)
            & (pf["frame"] <= hf + 15)
        ]
        if len(after) < 3:
            continue
        speeds = after["speed_ms"].values
        for j in range(1, len(speeds)):
            if speeds[j] > speeds[0] + 0.5:
                reaction_times.append((after.iloc[j]["frame"] - hf) / FPS)
                break
    result["reaction_time"] = {
        "avg_s": round(float(np.mean(reaction_times)), 2) if reaction_times else 0,
        "min_s": round(float(np.min(reaction_times)), 2) if reaction_times else 0,
        "max_s": round(float(np.max(reaction_times)), 2) if reaction_times else 0,
        "samples": len(reaction_times),
    }

    # ---- Hit zone (players_frames + hits_events) ----
    player_hit_frames = all_events[
        (all_events["event"] == "player_hit") & (all_events["player"] == player)
    ]["frame"].values
    net_zone = mid_zone = back_zone = 0
    for f in player_hit_frames:
        pos = pf[(pf["player"] == player) & (pf["frame"] >= f - 2) & (pf["frame"] <= f + 2)]
        if pos.empty:
            continue
        y = pos.iloc[0]["y_m"]
        if 7.5 < y < 12.5:
            net_zone += 1
        elif (team == "A" and y < 5) or (team == "B" and y > 15):
            back_zone += 1
        else:
            mid_zone += 1
    total_zone = net_zone + mid_zone + back_zone
    result["hit_zone"] = {
        "net_pct": round(net_zone / max(total_zone, 1) * 100, 1),
        "mid_pct": round(mid_zone / max(total_zone, 1) * 100, 1),
        "back_pct": round(back_zone / max(total_zone, 1) * 100, 1),
    }

    # ---- Net approach win rate (players_frames + rallies + hits) ----
    net_approaches = 0
    net_wins = 0
    if rallies is not None and not rallies.empty:
        for _, r in rallies.iterrows():
            sf = _safe_float(r.get("start_frame"))
            ef = _safe_float(r.get("end_frame"))
            pr = pf[(pf["player"] == player) & (pf["frame"] >= sf) & (pf["frame"] <= ef)]
            if pr.empty:
                continue
            at_net = pr[pr["y_m"].between(7.5, 12.5)]
            if len(at_net) > 5:
                net_approaches += 1
                rh = all_events[
                    (all_events["frame"] >= sf)
                    & (all_events["frame"] <= ef)
                    & (all_events["event"] == "player_hit")
                ].sort_values("frame")
                if not rh.empty:
                    last = rh.iloc[-1]["player"]
                    last_team = PLAYER_TEAM.get(str(last), "?")
                    if last_team != team:
                        net_wins += 1
    result["net_approach"] = {
        "total": net_approaches,
        "wins": net_wins,
        "win_pct": round(net_wins / max(net_approaches, 1) * 100, 1),
    }

    # ---- Fatigue (players_frames + rallies) ----
    if rallies is not None and not rallies.empty:
        speeds_per_rally: list[float] = []
        for _, r in rallies.iterrows():
            sf = _safe_float(r.get("start_frame"))
            ef = _safe_float(r.get("end_frame"))
            pr = pf[(pf["player"] == player) & (pf["frame"] >= sf) & (pf["frame"] <= ef)]
            if len(pr) > 5:
                speeds_per_rally.append(float(pr["speed_ms"].mean()))
        if len(speeds_per_rally) >= 4:
            mid = len(speeds_per_rally) // 2
            first_half = float(np.mean(speeds_per_rally[:mid]))
            second_half = float(np.mean(speeds_per_rally[mid:]))
            change_pct = round((second_half - first_half) / max(first_half, 0.01) * 100, 1)
        else:
            first_half = second_half = 0.0
            change_pct = 0.0
        result["fatigue"] = {
            "first_half_kmh": round(first_half * 3.6, 1),
            "second_half_kmh": round(second_half * 3.6, 1),
            "change_pct": change_pct,
        }
    else:
        result["fatigue"] = {"first_half_kmh": 0, "second_half_kmh": 0, "change_pct": 0}

    # ---- Ball height / arc (ball3d_xyz + hits_events) ----
    if ball is not None and not ball.empty:
        ball_df = ball.copy()
        ball_df["frame"] = pd.to_numeric(ball_df["frame"], errors="coerce")
        ph = all_events[(all_events["event"] == "player_hit") & (all_events["player"] == player)]
        heights: list[float] = []
        for _, h in ph.iterrows():
            hf = h["frame"]
            arc = ball_df[(ball_df["frame"] >= hf) & (ball_df["frame"] <= hf + 30)]
            if len(arc) > 0:
                heights.append(float(arc["Z_m"].max()))
        high_count = sum(1 for h in heights if h > 3.0)
        result["ball_height"] = {
            "avg_max_m": round(float(np.mean(heights)), 2) if heights else 0,
            "high_ball_pct": round(high_count / max(len(heights), 1) * 100, 1),
            "total_analyzed": len(heights),
        }
    else:
        result["ball_height"] = {"avg_max_m": 0, "high_ball_pct": 0, "total_analyzed": 0}

    # ---- Serve+1 (rallies + hits + players_frames) ----
    if rallies is not None and not rallies.empty:
        served = rallies[rallies["server"] == player]
        post_speeds: list[float] = []
        to_net = 0
        for _, r in served.iterrows():
            sf = _safe_float(r.get("start_frame"))
            post = pf[(pf["player"] == player) & (pf["frame"] >= sf + 25) & (pf["frame"] <= sf + 50)]
            pre = pf[(pf["player"] == player) & (pf["frame"] >= sf) & (pf["frame"] <= sf + 10)]
            if len(post) > 0 and len(pre) > 0:
                post_speeds.append(float(post["speed_ms"].mean()))
                pre_y = float(pre["y_m"].mean())
                post_y = float(post["y_m"].mean())
                if team == "A" and post_y > pre_y + 1:
                    to_net += 1
                elif team == "B" and post_y < pre_y - 1:
                    to_net += 1
        total_srv = len(served)
        result["serve_plus_one"] = {
            "avg_speed_kmh": round(float(np.mean(post_speeds)) * 3.6, 1) if post_speeds else 0,
            "net_approach_pct": round(to_net / max(total_srv, 1) * 100, 1),
        }
    else:
        result["serve_plus_one"] = {"avg_speed_kmh": 0, "net_approach_pct": 0}

    return result


def compute_team_coordination(
    pf: pd.DataFrame,
    team: str,
) -> dict:
    """Compute team coordination metrics from players_frames."""
    p1, p2 = TEAM_PLAYERS[team]
    f1 = pf[pf["player"] == p1][["frame", "x_m", "y_m"]].rename(columns={"x_m": "x1", "y_m": "y1"})
    f2 = pf[pf["player"] == p2][["frame", "x_m", "y_m"]].rename(columns={"x_m": "x2", "y_m": "y2"})
    merged = f1.merge(f2, on="frame")
    if merged.empty:
        return {"avg_dist_m": 0, "x_spread_m": 0, "y_spread_m": 0, "both_net_pct": 0, "both_back_pct": 0}
    merged["dist"] = np.sqrt((merged["x1"] - merged["x2"]) ** 2 + (merged["y1"] - merged["y2"]) ** 2)
    merged["x_spread"] = (merged["x1"] - merged["x2"]).abs()
    merged["y_spread"] = (merged["y1"] - merged["y2"]).abs()
    n = len(merged)
    both_net = len(merged[merged["y1"].between(7.5, 12.5) & merged["y2"].between(7.5, 12.5)])
    both_back = len(merged[
        ((merged["y1"] < 5) | (merged["y1"] > 15)) & ((merged["y2"] < 5) | (merged["y2"] > 15))
    ])
    return {
        "avg_dist_m": round(float(merged["dist"].mean()), 2),
        "x_spread_m": round(float(merged["x_spread"].mean()), 2),
        "y_spread_m": round(float(merged["y_spread"].mean()), 2),
        "both_net_pct": round(both_net / n * 100, 1),
        "both_back_pct": round(both_back / n * 100, 1),
    }


# ===================================================================
# ENRICHED metrics (from optional CSVs)
# ===================================================================

def compute_enriched(
    hits_rich: pd.DataFrame | None,
    net_passes: pd.DataFrame | None,
    player_hand: pd.DataFrame | None,
    players_stats: pd.DataFrame | None,
    serves_selected: pd.DataFrame | None,
    rallies: pd.DataFrame | None,
    hits: pd.DataFrame,
    player: str,
) -> dict:
    """Compute all 10 enriched metrics from optional CSVs."""
    result: dict[str, Any] = {}
    slot = PLAYER_SLOT[player]  # 1-4

    # ---- 1. Forehand vs Backhand % ----
    fh_bh = {"forehand_pct": 0, "backhand_pct": 0, "hand": ""}
    if hits_rich is not None and player_hand is not None:
        hand_row = player_hand[player_hand["player"].astype(str) == str(slot)]
        if hand_row.empty:
            hand_row = player_hand[player_hand["player"].astype(str) == player]
        dominant = str(hand_row.iloc[0]["hand"]).upper() if not hand_row.empty else ""
        fh_bh["hand"] = dominant
        ph = hits_rich[
            (hits_rich["player"].astype(str) == str(slot))
            & (hits_rich["kind"] == "hit")
        ]
        if not ph.empty and "swing_hand" in ph.columns and dominant:
            swings = ph["swing_hand"].dropna()
            total = len(swings)
            if total > 0:
                forehand = len(swings[swings.str.upper() == dominant])
                fh_bh["forehand_pct"] = round(forehand / total * 100, 1)
                fh_bh["backhand_pct"] = round((total - forehand) / total * 100, 1)
    result["forehand_backhand"] = fh_bh

    # ---- 2. Power ratio (speed_after / speed_before) ----
    power = {"avg_ratio": 0, "max_ratio": 0, "accelerating_pct": 0}
    if hits_rich is not None:
        ph = hits_rich[
            (hits_rich["player"].astype(str) == str(slot))
            & (hits_rich["kind"] == "hit")
        ].copy()
        if not ph.empty and "speed_before" in ph.columns and "speed_after" in ph.columns:
            sb = pd.to_numeric(ph["speed_before"], errors="coerce")
            sa = pd.to_numeric(ph["speed_after"], errors="coerce")
            valid = (sb > 0.5) & sa.notna()
            if valid.any():
                ratios = (sa[valid] / sb[valid]).values
                power["avg_ratio"] = round(float(np.mean(ratios)), 2)
                power["max_ratio"] = round(float(np.max(ratios)), 2)
                power["accelerating_pct"] = round(float(np.sum(ratios > 1.0)) / len(ratios) * 100, 1)
    result["power_ratio"] = power

    # ---- 3. Targeting (who targets whom) ----
    targeting: dict[str, Any] = {"targets": {}, "targeted_by": {}}
    if net_passes is not None and not net_passes.empty:
        team = PLAYER_TEAM[player]
        opp_players = TEAM_PLAYERS["B" if team == "A" else "A"]
        sent = net_passes[net_passes["sender"].astype(str) == str(slot)]
        for opp in opp_players:
            opp_slot = PLAYER_SLOT[opp]
            to_opp = len(sent[sent["receiver"].astype(str) == str(opp_slot)])
            targeting["targets"][opp] = to_opp
        received = net_passes[net_passes["receiver"].astype(str) == str(slot)]
        for opp in opp_players:
            opp_slot = PLAYER_SLOT[opp]
            from_opp = len(received[received["sender"].astype(str) == str(opp_slot)])
            targeting["targeted_by"][opp] = from_opp
        total_sent = len(sent)
        if total_sent > 0:
            targeting["targets_pct"] = {
                k: round(v / total_sent * 100, 1)
                for k, v in targeting["targets"].items()
            }
    result["targeting"] = targeting

    # ---- 4. Rally end reasons ----
    rally_endings: dict[str, int] = {}
    if rallies is not None and "end_reason" in rallies.columns:
        counts = rallies["end_reason"].value_counts().to_dict()
        rally_endings = {str(k): int(v) for k, v in counts.items()}
    result["rally_endings"] = rally_endings

    # ---- 5. Warm-up filter (count match vs warm-up serves) ----
    warmup = {"warmup_serves": 0, "match_serves": 0}
    if serves_selected is not None and "phase" in serves_selected.columns:
        srv = serves_selected[serves_selected["serve_player"].astype(str) == str(slot)]
        if srv.empty:
            srv = serves_selected[serves_selected["serve_player"].astype(str) == player]
        warmup["warmup_serves"] = int((srv["phase"] == "warm-up").sum())
        warmup["match_serves"] = int((srv["phase"] != "warm-up").sum())
    result["warmup_filter"] = warmup

    # ---- 6. Side performance (deuce vs advantage) ----
    side_perf = {"deuce_rallies": 0, "advantage_rallies": 0}
    if rallies is not None and "side" in rallies.columns:
        side_perf["deuce_rallies"] = 0
        side_perf["advantage_rallies"] = 0
        team = PLAYER_TEAM[player]
        team_rallies = rallies[rallies["server"].isin(TEAM_PLAYERS[team])]
        if not team_rallies.empty:
            side_counts = team_rallies["side"].value_counts().to_dict()
            side_perf["deuce_rallies"] = int(side_counts.get("right", 0))
            side_perf["advantage_rallies"] = int(side_counts.get("left", 0))
        opp_team = "B" if team == "A" else "A"
        opp_rallies = rallies[rallies["server"].isin(TEAM_PLAYERS[opp_team])]
        # Receiving side analysis
        side_perf["receiving_deuce"] = 0
        side_perf["receiving_advantage"] = 0
        if not opp_rallies.empty:
            rcv_sides = opp_rallies["side"].value_counts().to_dict()
            side_perf["receiving_deuce"] = int(rcv_sides.get("right", 0))
            side_perf["receiving_advantage"] = int(rcv_sides.get("left", 0))
    result["side_performance"] = side_perf

    # ---- 7. Contact quality (ball_wrist distance) ----
    contact = {"avg_distance_m": 0, "clean_hit_pct": 0, "total_analyzed": 0}
    if hits_rich is not None and "ball_wrist" in hits_rich.columns:
        ph = hits_rich[
            (hits_rich["player"].astype(str) == str(slot))
            & (hits_rich["kind"] == "hit")
        ]
        bw = pd.to_numeric(ph["ball_wrist"], errors="coerce").dropna()
        if len(bw) > 0:
            contact["avg_distance_m"] = round(float(bw.mean()), 3)
            contact["clean_hit_pct"] = round(float((bw < 0.5).sum()) / len(bw) * 100, 1)
            contact["total_analyzed"] = int(len(bw))
    result["contact_quality"] = contact

    # ---- 8. Rally length (exchanges per rally) ----
    rally_length = {"avg_exchanges": 0, "max_exchanges": 0, "short_pct": 0, "long_pct": 0}
    if net_passes is not None and not net_passes.empty:
        if "n" in net_passes.columns:
            # n resets per rally — count max n per rally group
            # Group by looking for n resets (n goes 1,2,3... then back to 1)
            exchanges = net_passes.groupby(
                (net_passes["n"] == 1).cumsum()
            )["n"].max()
        else:
            exchanges = pd.Series([len(net_passes)])
        if len(exchanges) > 0:
            rally_length["avg_exchanges"] = round(float(exchanges.mean()), 1)
            rally_length["max_exchanges"] = int(exchanges.max())
            rally_length["short_pct"] = round(float((exchanges <= 3).sum()) / len(exchanges) * 100, 1)
            rally_length["long_pct"] = round(float((exchanges > 6).sum()) / len(exchanges) * 100, 1)
    result["rally_length"] = rally_length

    # ---- 9. Team repeat (double touches) ----
    team_repeat = {"count": 0, "pct": 0}
    if hits_rich is not None and "team_repeat" in hits_rich.columns:
        ph = hits_rich[
            (hits_rich["player"].astype(str) == str(slot))
            & (hits_rich["kind"] == "hit")
        ]
        tr = ph["team_repeat"].fillna(False)
        total = len(ph)
        if total > 0:
            repeats = int(tr.astype(bool).sum())
            team_repeat["count"] = repeats
            team_repeat["pct"] = round(repeats / total * 100, 1)
    result["team_repeat"] = team_repeat

    # ---- 10. Speed P98 (from pre-computed stats) ----
    speed_p98 = {"speed_p98_kmh": 0, "sprints_gt_5ms": 0}
    if players_stats is not None and not players_stats.empty:
        row = players_stats[players_stats["player"].astype(str) == player]
        if row.empty:
            row = players_stats[players_stats["player"].astype(str) == str(slot)]
        if not row.empty:
            speed_p98["speed_p98_kmh"] = round(float(row.iloc[0].get("speed_p98_kmh", 0)), 1)
            speed_p98["sprints_gt_5ms"] = int(row.iloc[0].get("sprints_gt_5ms", 0))
    result["speed_p98"] = speed_p98

    return result


# ===================================================================
# SUMMARY metrics
# ===================================================================

def compute_summary(
    position: dict,
    intensity: dict,
    shots: dict,
    serve_returns: dict,
    player: str,
) -> dict:
    # --- best stats ---
    best = []

    # Service regularity — use actual first-serve % from serve_returns
    srv = serve_returns.get("serve", {})
    first_pct = srv.get("first_serve_pct", 0)
    qual = "Excellente" if first_pct > 80 else "Bonne base" if first_pct > 60 else "À améliorer"
    sub = "Sécurité de mise en jeu" if first_pct > 70 else "Marge de progression au service"
    best.append({"label": "Régularité au Service", "value": f"{first_pct}%",
                 "qualifier": qual, "subtitle": f"{first_pct}% de premières balles"})

    # Speed — use ball/shot speed, not player movement speed
    speed = shots.get("speed_max_kmh", 0)
    qual = "Explosif" if speed > 100 else "Puissant" if speed > 60 else "Contrôlé" if speed > 30 else "Modéré"
    best.append({"label": "Vitesse Max Frappe", "value": f"{speed} km/h",
                 "qualifier": qual, "subtitle": "Vitesse maximale de frappe"})

    # Volume
    dist = position.get("distance_km", 0)
    qual = "Très actif" if dist > 3 else "Actif" if dist > 2 else "Modéré"
    sub = "Excellente mobilité générale" if dist > 2 else "Mobilité correcte"
    best.append({"label": "Volume de Jeu", "value": f"{dist} km",
                 "qualifier": qual, "subtitle": f"{dist} km parcourus"})

    # --- coach advice ---
    strengths, improvements = _coach_tips(position, intensity, shots)

    return {
        "overall_score": position.get("performance_score", 0),
        "best_stats": best,
        "progression": None,
        "coach_advice": {
            "strengths": strengths,
            "improvements": improvements,
            "program_url": None,
        },
        "trend_pct": None,
    }


def _coach_tips(pos: dict, intens: dict, shots: dict) -> tuple[list[str], list[str]]:
    strengths = []
    improvements = []

    # Strengths
    if pos.get("valid_pct", 0) > 75:
        strengths.append(
            f"Bonne régularité en fond de court ({pos['valid_pct']}% de remises réussies)"
        )
    if pos.get("surface_pct", 0) > 65:
        strengths.append("Excellente couverture du terrain")
    shot_status = pos.get("shot_status", {})
    if shot_status.get("retour_direct", 0) > 30:
        strengths.append(
            "Recherche intelligente du centre (T) pour sécuriser les échanges"
        )
    if intens.get("sprints", {}).get("count", 0) > 15:
        strengths.append("Bon engagement physique avec des sprints réguliers")
    if shots.get("speed_max_kmh", 0) > 60:
        strengths.append("Frappes puissantes disponibles en arme")

    # Improvements
    if pos.get("dist_to_net_m", 10) > 7:
        improvements.append("Oser monter au filet après avoir lobé les adversaires")
    if intens.get("distribution", {}).get("eleve", 0) < 25:
        improvements.append("Augmenter les phases d'intensité élevée")
    if shots.get("reaction_avg_s", 1) > 0.7:
        improvements.append("Préparer la raquette plus tôt sur les balles rapides")
    if pos.get("dist_to_net_m", 5) > 5 and pos.get("zones", {}).get("defense_pct", 0) > 40:
        improvements.append("Laisser la balle taper la vitre arrière pour se donner du temps")

    if not strengths:
        strengths.append("Données insuffisantes pour identifier des points forts")
    if not improvements:
        improvements.append("Données insuffisantes pour des axes d'amélioration")

    return strengths[:4], improvements[:4]


def _heatmap_cells(heatmap: pd.DataFrame | None, player: str) -> list[dict]:
    if heatmap is None:
        return []
    ph = heatmap[heatmap["player"] == player].copy()
    if ph.empty:
        return []
    ph["cx"] = (ph["x_from_m"] + ph["x_to_m"]) / 2
    ph["cy"] = (ph["y_from_m"] + ph["y_to_m"]) / 2
    top = ph.nlargest(200, "share_pct")
    return [
        {"x": round(float(r.cx), 2), "y": round(float(r.cy), 2), "pct": round(float(r.share_pct), 3)}
        for _, r in top.iterrows()
    ]


# ===================================================================
# RADAR: 6 key metrics per player (0–100 scores)
# ===================================================================

def compute_radar(
    pos_data: dict,
    shots_data: dict,
    serve_data: dict,
    pf: pd.DataFrame,
    hits: pd.DataFrame,
    ball: pd.DataFrame | None,
    player: str,
) -> dict:
    """Compute 6 radar metrics for a player, each scored 0–100."""

    # 1. Contrôle du service
    srv = serve_data.get("serve", {})
    srv_total = srv.get("total", 0)
    srv_win = srv.get("winners_pct", 0)
    srv_speed = srv.get("avg_speed_kmh", 0)
    if srv_total > 0:
        speed_component = min(srv_speed / 90, 1.0)
        win_component = srv_win / 100
        vol_component = min(srv_total / 15, 1.0)
        service_control = round((speed_component * 40 + win_component * 40 + vol_component * 20), 1)
    else:
        service_control = 0

    # 2. Puissance en attaque
    speed_max = shots_data.get("speed_max_kmh", 0)
    speed_avg = shots_data.get("speed_avg_kmh", 0)
    by_type = shots_data.get("by_type") or {}
    total_shots = shots_data.get("total", 1) or 1
    smash_count = by_type.get("smash", 0) + by_type.get("bandeja", 0) + by_type.get("vibora", 0)
    smash_ratio = smash_count / total_shots
    speed_component = min(speed_max / 120, 1.0)
    avg_component = min(speed_avg / 70, 1.0)
    attack_power = round((speed_component * 35 + avg_component * 35 + min(smash_ratio * 3, 1.0) * 30), 1)

    # 3. Agressivité des coups
    zones = pos_data.get("zones", {})
    attack_zone_pct = zones.get("attack_pct", 0)
    fault_pct = shots_data.get("fault_pct", 0)
    aggr_speed = min(speed_avg / 60, 1.0)
    aggr_zone = attack_zone_pct / 100 if attack_zone_pct else 0
    aggr_fault = max(0, 1 - fault_pct / 50)
    aggressiveness = round((aggr_speed * 30 + aggr_zone * 40 + aggr_fault * 30), 1)

    # 4. Coups vers les espaces non couverts
    targeting_score = _compute_targeting_score(hits, ball, pf, player)

    # 5. Couverture du terrain
    surface = pos_data.get("surface_pct", 0)
    coverage = pos_data.get("coverage", {})
    h_cov = coverage.get("horizontal_pct", 0)
    v_cov = coverage.get("vertical_pct", 0)
    court_coverage = round(surface * 0.4 + h_cov * 0.3 + v_cov * 0.3, 1)

    # 6. Vitesse de service
    srv_max = srv.get("max_speed_kmh", 0)
    if srv_max > 0:
        service_speed = round(min(srv_max / 100, 1.0) * 70 + min(srv_speed / 80, 1.0) * 30, 1)
    else:
        service_speed = 0

    return {
        "service_control": min(service_control, 100),
        "attack_power": min(attack_power, 100),
        "aggressiveness": min(aggressiveness, 100),
        "targeting": min(targeting_score, 100),
        "court_coverage": min(court_coverage, 100),
        "service_speed": min(service_speed, 100),
    }


def _compute_targeting_score(
    hits: pd.DataFrame,
    ball: pd.DataFrame | None,
    pf: pd.DataFrame,
    player: str,
) -> float:
    """Score how well a player targets uncovered spaces (0–100)."""
    if ball is None or ball.empty:
        return 0

    team = PLAYER_TEAM[player]
    opp_team = "B" if team == "A" else "A"
    opp_players = TEAM_PLAYERS[opp_team]

    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]
    if player_hits.empty:
        return 0

    distances = []
    for _, hit_row in player_hits.iterrows():
        hit_frame = _safe_float(hit_row.get("frame"))
        if hit_frame <= 0:
            continue

        hit_idx = hits.index.get_loc(hit_row.name)
        bounce_pos = None
        for fwd in range(1, min(len(hits) - hit_idx, 8)):
            nxt = hits.iloc[hit_idx + fwd]
            ev = nxt["event"]
            if ev == "floor_bounce":
                bx = _safe_float(nxt.get("X"))
                by = _safe_float(nxt.get("Y"))
                if bx > 0 and by > 0:
                    bounce_pos = (bx, by)
                break
            elif ev == "player_hit":
                break

        if bounce_pos is None:
            continue

        bounce_frame = _safe_float(hits.iloc[hit_idx + fwd].get("frame")) if fwd < len(hits) - hit_idx else hit_frame
        opp_frames = pf[
            (pf["player"].isin(opp_players)) &
            (pf["frame"] >= bounce_frame - 5) &
            (pf["frame"] <= bounce_frame + 5)
        ]
        if opp_frames.empty:
            continue

        min_dist = float("inf")
        for _, of in opp_frames.iterrows():
            ox = _safe_float(of.get("x_m"))
            oy = _safe_float(of.get("y_m"))
            if ox > 0 and oy > 0:
                d = math.sqrt((bounce_pos[0] - ox) ** 2 + (bounce_pos[1] - oy) ** 2)
                min_dist = min(min_dist, d)

        if min_dist < float("inf"):
            distances.append(min_dist)

    if not distances:
        return 0

    avg_dist = np.mean(distances)
    return round(min(avg_dist / 4.0, 1.0) * 100, 1)


# ===================================================================
# MATCH STATS – Grand Slam style team-level comparison
# ===================================================================

def compute_match_stats(
    rallies: pd.DataFrame | None,
    hits: pd.DataFrame,
    player_frames: pd.DataFrame | None,
    serves_selected: pd.DataFrame | None,
    serves_all: pd.DataFrame | None = None,
) -> dict:
    """Compute Grand-Slam-style team-level match statistics."""
    empty: dict = {}
    if rallies is None or rallies.empty or hits is None or hits.empty:
        return empty

    all_events = hits.copy()
    all_events["frame"] = pd.to_numeric(all_events["frame"], errors="coerce")

    # Filter match-phase rallies (exclude warm-up)
    match_rally_nums: set | None = None
    if serves_selected is not None and "phase" in serves_selected.columns:
        match_serves = serves_selected[serves_selected["phase"] == "match"]
        if "rally" in match_serves.columns:
            match_rally_nums = set(match_serves["rally"].astype(int).tolist())

    # Include far-team rallies constructed from serves_all
    if match_rally_nums is not None and "end_reason" in rallies.columns:
        estimated = rallies[rallies["end_reason"] == "estimated"]
        if not estimated.empty:
            match_rally_nums |= set(estimated["rally"].astype(int).tolist())

    # Detect 2nd serves via position-based heuristic
    second_serve_rallies: set[int] = set()
    if player_frames is not None and not player_frames.empty:
        pf_all = player_frames.copy()
        pf_all["frame"] = pd.to_numeric(pf_all["frame"], errors="coerce")
        prev_server = None
        prev_side = None
        for _, rally in rallies.sort_values("start_frame").iterrows():
            srv = rally["server"]
            sf = _safe_float(rally.get("start_frame"))
            nearby = pf_all[
                (pf_all["player"] == srv)
                & (pf_all["frame"] >= sf - 10)
                & (pf_all["frame"] <= sf + 10)
            ]
            if nearby.empty:
                prev_server = srv
                prev_side = None
                continue
            x = nearby.iloc[0]["x_m"]
            cur_side = "R" if x >= COURT_WIDTH / 2 else "L"
            if srv == prev_server and prev_side is not None and cur_side == prev_side:
                second_serve_rallies.add(int(rally.get("rally", -1)))
            prev_server = srv
            prev_side = cur_side

    # Analyse each rally
    results: list[dict] = []
    for _, rally in rallies.iterrows():
        rally_num = int(rally.get("rally", 0))
        if match_rally_nums is not None and rally_num not in match_rally_nums:
            continue

        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        if sf == 0 and ef == 0:
            continue

        rev = all_events[(all_events["frame"] >= sf) & (all_events["frame"] <= ef)]
        player_hits = rev[rev["event"] == "player_hit"]
        if player_hits.empty:
            continue

        server = str(rally.get("server", ""))
        serving_team = PLAYER_TEAM.get(server, "")
        is_2nd = rally_num in second_serve_rallies
        is_ace = len(player_hits) == 1 and str(player_hits.iloc[0]["player"]) == server

        last_hit = player_hits.iloc[-1]
        last_hitter_team = PLAYER_TEAM.get(str(last_hit["player"]), "")

        end_event = ""
        last_idx = all_events.index.get_loc(last_hit.name) if last_hit.name in all_events.index else -1
        if 0 <= last_idx < len(all_events) - 1:
            end_event = str(all_events.iloc[last_idx + 1].get("event", ""))

        if end_event == "net_hit" or end_event.startswith("wall_"):
            winning_team = "B" if last_hitter_team == "A" else "A"
        else:
            winning_team = last_hitter_team if last_hitter_team else serving_team

        results.append({
            "serving_team": serving_team,
            "winning_team": winning_team,
            "is_2nd_serve": is_2nd,
            "is_ace": is_ace,
        })

    if not results:
        return empty

    total_points = len(results)
    stats: dict = {}

    for team in ["A", "B"]:
        opp = "B" if team == "A" else "A"
        points_won = sum(1 for r in results if r["winning_team"] == team)

        serve_pts = [r for r in results if r["serving_team"] == team]
        serve_won = sum(1 for r in serve_pts if r["winning_team"] == team)

        ret_pts = [r for r in results if r["serving_team"] == opp]
        ret_won = sum(1 for r in ret_pts if r["winning_team"] == team)

        first_s = [r for r in serve_pts if not r["is_2nd_serve"]]
        second_s = [r for r in serve_pts if r["is_2nd_serve"]]
        first_s_won = sum(1 for r in first_s if r["winning_team"] == team)
        second_s_won = sum(1 for r in second_s if r["winning_team"] == team)

        first_r = [r for r in ret_pts if not r["is_2nd_serve"]]
        second_r = [r for r in ret_pts if r["is_2nd_serve"]]
        first_r_won = sum(1 for r in first_r if r["winning_team"] == team)
        second_r_won = sum(1 for r in second_r if r["winning_team"] == team)

        aces = sum(1 for r in serve_pts if r["is_ace"] and r["winning_team"] == team)
        double_faults = sum(1 for r in second_s if r["is_ace"] and r["winning_team"] != team)

        streak = max_streak = 0
        for r in results:
            if r["winning_team"] == team:
                streak += 1
                max_streak = max(max_streak, streak)
            else:
                streak = 0

        svc_games = ret_games = 0
        cur = None
        for r in results:
            if r["serving_team"] != cur:
                cur = r["serving_team"]
                if cur == team:
                    svc_games += 1
                else:
                    ret_games += 1

        _p = lambda n, d: round(n / max(d, 1) * 100)
        stats[team] = {
            "points_won": points_won, "points_total": total_points,
            "points_won_pct": _p(points_won, total_points),
            "serve_won": serve_won, "serve_total": len(serve_pts),
            "serve_won_pct": _p(serve_won, len(serve_pts)),
            "return_won": ret_won, "return_total": len(ret_pts),
            "return_won_pct": _p(ret_won, len(ret_pts)),
            "longest_streak": max_streak,
            "aces": aces, "double_faults": double_faults,
            "first_serve_won": first_s_won, "first_serve_total": len(first_s),
            "first_serve_won_pct": _p(first_s_won, len(first_s)),
            "second_serve_won": second_s_won, "second_serve_total": len(second_s),
            "second_serve_won_pct": _p(second_s_won, len(second_s)),
            "service_games": svc_games,
            "first_return_won": first_r_won, "first_return_total": len(first_r),
            "first_return_won_pct": _p(first_r_won, len(first_r)),
            "second_return_won": second_r_won, "second_return_total": len(second_r),
            "second_return_won_pct": _p(second_r_won, len(second_r)),
            "return_games": ret_games,
        }

    return stats


# ===================================================================
# MASTER: compute everything for one match
# ===================================================================

def compute_all(csvs: dict[str, pd.DataFrame]) -> dict:
    """Compute ALL analytics from loaded CSV dataframes."""
    pf = csvs.get("players_frames")
    hits = csvs.get("hits_events")
    ball = csvs.get("ball3d_xyz")
    events = csvs.get("all_events")
    rallies = csvs.get("rallies_selected")
    heatmap = csvs.get("players_heatmap_cells")
    # Optional enriched CSVs
    hits_rich = csvs.get("hits_rich")
    net_passes = csvs.get("net_passes")
    player_hand = csvs.get("player_hand")
    players_stats = csvs.get("players_stats")
    serves_selected = csvs.get("serves_selected")
    serves_all = csvs.get("serves_all")

    if pf is None or hits is None:
        raise ValueError("players_frames and hits_events CSVs are required")

    # --- Normalize hits: merge hits_events + all_events into unified df ---
    if "event" not in hits.columns:
        # New CSV format: hits_events has "kind" column, not "event"
        if "kind" in hits.columns:
            hits = hits[hits["kind"].isin(["hit", "hit_unconfirmed"])].copy()
        hits["event"] = "player_hit"
        # Rename speed columns to match expected names
        if "speed_after" in hits.columns and "speed_out_ms" not in hits.columns:
            hits = hits.rename(columns={"speed_after": "speed_out_ms", "speed_before": "speed_in_ms"})
        # Map ball_X/ball_Y → X/Y for consistency with all_events
        if "ball_X" in hits.columns and "X" not in hits.columns:
            hits = hits.rename(columns={"ball_X": "X", "ball_Y": "Y"})
        # Normalize player column: 1.0 → "J1", 2.0 → "J2", etc.
        if "player" in hits.columns:
            hits["player"] = hits["player"].apply(
                lambda v: f"J{int(float(v))}" if pd.notna(v) and str(v).replace('.', '', 1).isdigit() else v
            )
        # Merge with all_events (ball events) if available
        if events is not None and not events.empty:
            # Parse time column → t_s (t_sub is NOT seconds, it's sub-frame counter)
            if "t_s" not in events.columns and "time" in events.columns:
                def _parse_time_str(t):
                    try:
                        parts = str(t).split(":")
                        return int(parts[0]) * 60 + float(parts[1])
                    except Exception:
                        return np.nan
                events["t_s"] = events["time"].apply(_parse_time_str)
            # Keep ALL columns from hits; concat with all_events (pandas fills NaN for missing cols)
            hits = pd.concat([hits, events], ignore_index=True)
        hits["frame"] = pd.to_numeric(hits["frame"], errors="coerce")
        hits = hits.sort_values("frame").reset_index(drop=True)
        # Ensure expected columns exist (may be absent in new CSV format)
        for col in ["stroke", "speed_out_ms", "speed_in_ms"]:
            if col not in hits.columns:
                hits[col] = np.nan

    # --- Build rallies for teams missing from rallies_selected ---
    # serves_all may contain serves from teams rejected by the pipeline
    if serves_all is not None and not serves_all.empty and rallies is not None:
        existing_servers = set(rallies["server"].unique()) if not rallies.empty else set()
        all_players = {"J1", "J2", "J3", "J4"}
        missing_servers = all_players - existing_servers
        if missing_servers:
            match_serves = serves_all[serves_all["phase"] == "match"].copy()
            match_serves["server"] = match_serves["serve_player"].apply(
                lambda v: f"J{int(float(v))}" if pd.notna(v) else ""
            )
            far_serves = match_serves[match_serves["server"].isin(missing_servers)].sort_values("frame_hit")
            if not far_serves.empty:
                new_rallies = []
                far_list = far_serves.reset_index(drop=True)
                max_frame = int(pf["frame"].max()) if "frame" in pf.columns else 999999
                for i, row in far_list.iterrows():
                    sf = int(row["frame_hit"])
                    if i + 1 < len(far_list):
                        ef = int(far_list.iloc[i + 1]["frame_hit"]) - 1
                    else:
                        ef = max_frame
                    next_rally = rallies[rallies["start_frame"] > sf]
                    if not next_rally.empty:
                        ef = min(ef, int(next_rally.iloc[0]["start_frame"]) - 1)
                    duration = round((ef - sf) / FPS, 2)
                    new_rallies.append({
                        "rally": int(rallies["rally"].max()) + i + 1 if not rallies.empty else i + 1,
                        "server": row["server"],
                        "serve_num": int(row.get("num", i + 1)),
                        "start_frame": sf,
                        "end_frame": ef,
                        "start_s": round(sf / FPS, 2),
                        "end_s": round(ef / FPS, 2),
                        "duration_s": duration,
                        "end_reason": "estimated",
                        "team": str(row.get("team", "")),
                        "side": str(row.get("side", "")),
                    })
                if new_rallies:
                    extra = pd.DataFrame(new_rallies)
                    rallies = pd.concat([rallies, extra], ignore_index=True)
                    rallies = rallies.sort_values("start_frame").reset_index(drop=True)

    # Ensure numeric types
    pf["speed_ms"] = pd.to_numeric(pf.get("speed_ms"), errors="coerce")
    pf["t"] = pd.to_numeric(pf.get("t"), errors="coerce")
    pf["in_play"] = pf.get("in_play", True)
    hits["t_s"] = pd.to_numeric(hits.get("t_s"), errors="coerce")

    # --- Filter out-of-rally hits (passes, ball pickups between points) ---
    hits = _mark_in_rally(hits, serves_all)

    players = ["J1", "J2", "J3", "J4"]

    # Match-level stats
    total_frames = int(pf["frame"].max()) if "frame" in pf.columns else 0
    duration_s = round(total_frames / FPS, 1) if total_frames else 0

    ball_points = len(ball) if ball is not None else 0
    ball_coverage = round(ball_points / total_frames * 100, 1) if total_frames else 0

    rallies_count = len(rallies) if rallies is not None else 0
    if rallies is not None and not rallies.empty:
        rallies["duration_s"] = pd.to_numeric(rallies["duration_s"], errors="coerce")
        effective_s = round(float(rallies["duration_s"].sum()))
    else:
        effective_s = 0

    # Per-player computations
    position_data = {}
    intensity_data = {}
    shots_data = {}
    summary_data = {}
    contribution_data = {}
    serve_returns_data = {}
    enriched_data = {}
    radar_data = {}
    player_cards = []

    for p in players:
        pos = compute_position(pf, hits, heatmap, p)
        intens = compute_intensity(pf, rallies, p)
        sh = compute_shots(hits, p)
        contrib = compute_contribution(rallies, hits, p)
        serve_ret = compute_serve_returns(rallies, hits, p, pf)
        cross = compute_cross_csv(pf, hits, rallies, ball, p)
        enriched = compute_enriched(
            hits_rich, net_passes, player_hand, players_stats,
            serves_selected, rallies, hits, p,
        )
        summ = compute_summary(pos, intens, sh, serve_ret, p)
        radar = compute_radar(pos, sh, serve_ret, pf, hits, ball, p)

        enriched_data[p] = enriched
        radar_data[p] = radar
        position_data[p] = {
            "timeline": pos["timeline"],
            "surface_pct": pos["surface_pct"],
            "dist_to_net_m": pos["dist_to_net_m"],
            "total_shots": pos["total_shots"],
            "shot_status": pos["shot_status"],
            "valid_pct": pos["valid_pct"],
            "performance_score": pos["performance_score"],
            "highlight": pos["highlight"],
            "speed_avg_kmh": pos["speed_avg_kmh"],
            "distance_km": pos["distance_km"],
            "speed_max_kmh": pos["speed_max_kmh"],
            "coverage": pos.get("coverage", {}),
            "zones": pos.get("zones", {}),
            "heatmap_cells": _heatmap_cells(heatmap, p),
        }
        intensity_data[p] = intens
        intensity_data[p]["reaction_time"] = cross["reaction_time"]
        intensity_data[p]["fatigue"] = cross["fatigue"]
        shots_data[p] = sh
        shots_data[p]["hit_zone"] = cross["hit_zone"]
        shots_data[p]["ball_height"] = cross["ball_height"]
        contribution_data[p] = contrib
        contribution_data[p]["net_approach"] = cross["net_approach"]
        serve_returns_data[p] = serve_ret
        serve_returns_data[p]["serve_plus_one"] = cross["serve_plus_one"]
        summary_data[p] = summ

        # Player card for frontend
        net_pct = round(100 - pos["dist_to_net_m"] / 10 * 100)
        d = pos["dist_to_net_m"]
        role = "FILET" if d < 3.5 else ("MI-COURT" if d < 6.5 else "FOND DE COURT")
        player_cards.append({
            "player_slot": PLAYER_SLOT[p],
            "player_name": f"Player {PLAYER_SLOT[p]}",
            "player_id": p,
            "team": PLAYER_TEAM[p],
            "movement_data": {
                "distance_km": pos["distance_km"],
                "max_speed_kmh": pos["speed_max_kmh"],
                "avg_speed_kmh": pos["speed_avg_kmh"],
            },
            "shots_data": {"total_shots": sh["total"]},
            "position_data": {"net_presence_pct": net_pct, "role": role},
            "overall_score": pos["performance_score"],
        })

    # Second pass: compute performance scores normalized against match maximums
    match_max = {
        "shots": max((position_data[p]["total_shots"] for p in players), default=1),
        "coverage": max((position_data[p]["surface_pct"] for p in players), default=1),
        "speed": max((position_data[p]["speed_max_kmh"] for p in players), default=1),
    }
    for i, p in enumerate(players):
        pos = position_data[p]
        perf = _performance_score(
            pos["total_shots"], pos["surface_pct"],
            pos["speed_max_kmh"], pos["valid_pct"], match_max,
        )
        position_data[p]["performance_score"] = perf
        summary_data[p]["overall_score"] = perf
        player_cards[i]["overall_score"] = perf

    # Team computations
    team_data = {}
    for t in ["A", "B"]:
        team_data[t] = compute_team(pf, hits, rallies, t)
        team_data[t]["coordination"] = compute_team_coordination(pf, t)

    # Grand-Slam-style match stats
    match_stats = compute_match_stats(rallies, hits, pf, serves_selected, serves_all)

    return {
        "analytics": {
            "match_id": "",
            "date": "",
            "venue": "",
            "court": "",
            "duration_s": duration_s,
            "fps": FPS,
            "ball_coverage_pct": ball_coverage,
            "rallies_count": rallies_count,
            "effective_time_s": effective_s,
            "position": position_data,
            "intensity": intensity_data,
            "shots": shots_data,
            "contribution": contribution_data,
            "serve_returns": serve_returns_data,
            "team": team_data,
            "match_stats": match_stats,
            "summary": summary_data,
            "enriched": enriched_data,
            "radar": radar_data,
        },
        "players": player_cards,
    }
