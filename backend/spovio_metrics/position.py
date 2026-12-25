"""Position tab: distance, speed, coverage, zones, role, timeline."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import ROLE_LABELS, _court_zone, _distance_m, _fmt_time_tick, _smoothed_speed
from .constants import (
    BACK_ZONE_M, COURT_LENGTH, COURT_WIDTH, FPS, HEAT_REPLAY_BINS, NET_Y, NET_ZONE_M, SURFACE_CELL_M,
    SURFACE_MIN_S,
)

HIGHLIGHTS = {
    "net": "Forte présence offensive au filet",
    "mid": "Excellente couverture en zone de transition",
    "back": "Position de fond de court solide, bonne couverture défensive",
}


def compute_position(
    pf: pd.DataFrame,
    heatmap: pd.DataFrame | None,
    player: str,
) -> dict:
    pdf = pf[pf["player"] == player].copy()
    pdf["speed_ms"] = pd.to_numeric(pdf["speed_ms"], errors="coerce")

    # --- distance ---
    distance_m = _distance_m(pdf)
    distance_km = round(distance_m / 1000.0, 2)

    # --- speed (max on the smoothed speed, like the sprints) ---
    smooth = _smoothed_speed(pdf["speed_ms"])
    speed_max_kmh = round(float(np.nanmax(smooth)) * 3.6, 1) if np.isfinite(smooth).any() else 0.0
    in_play_speed = pdf.loc[
        (pdf["in_play"] == True) & pdf["speed_ms"].notna() & (pdf["speed_ms"] > 0),  # noqa: E712
        "speed_ms",
    ]
    speed_avg_kmh = round(float(in_play_speed.mean()) * 3.6, 1) if len(in_play_speed) else 0.0

    # --- surface coverage ---
    # Always on the fixed grid of the player's own half: the heatmap CSV only
    # lists the cells visited (in two views), so its share of "covered" rows
    # did not measure the court.
    surface_pct = _compute_surface_grid(pdf)

    # --- distance to net ---
    in_play_rows = pdf[pdf["in_play"] == True]  # noqa: E712
    if len(in_play_rows):
        dist_net = round(float((in_play_rows["y_m"] - NET_Y).abs().mean()), 1)
    else:
        dist_net = None  # never in play: not measured

    # --- position timeline ---
    timeline = _position_timeline(pdf)

    # --- court coverage (vertical / horizontal) ---
    # Higher coverage = player uses more of the court area effectively.
    # Read in the player's own half: changing ends is not covering the court.
    if len(in_play_rows):
        xs, ys = _own_half_xy(in_play_rows)
        y_std = float(pd.Series(ys).std())
        x_std = float(pd.Series(xs).std())
        # Map std to coverage %: ~2m std = 50%, ~4m std = 80%, cap at ~95%
        vertical_coverage = round(min(95.0, max(10.0, y_std / 7.0 * 100)), 1)
        horizontal_coverage = round(min(95.0, max(10.0, x_std / 3.0 * 100)), 1)
    else:
        vertical_coverage = 0.0
        horizontal_coverage = 0.0
    coverage = {"vertical_pct": vertical_coverage, "horizontal_pct": horizontal_coverage}

    # --- zone distribution (% of in-play time in each zone) ---
    # Read from the distance to the net: teams change ends during a match
    zones = {"attack_pct": 0.0, "defense_pct": 0.0, "transition_pct": 0.0}
    dists = (pd.to_numeric(in_play_rows["y_m"], errors="coerce") - NET_Y).abs().dropna().to_numpy()
    if len(dists):
        attack = round(float(np.mean(dists < NET_ZONE_M)) * 100, 1)
        defense = round(float(np.mean(dists >= BACK_ZONE_M)) * 100, 1)
        zones = {
            "attack_pct": attack,
            "defense_pct": defense,
            "transition_pct": round(100 - attack - defense, 1),
        }

    # Role and highlight use the same zones as the timeline and the zone split
    zone = _court_zone(dist_net)

    return {
        "distance_km": distance_km,
        "speed_max_kmh": speed_max_kmh,
        "speed_avg_kmh": speed_avg_kmh,
        "surface_pct": surface_pct,
        "dist_to_net_m": dist_net,
        "role": ROLE_LABELS[zone],
        "timeline": timeline,
        "performance_score": 0,
        "highlight": HIGHLIGHTS[zone],
        "coverage": coverage,
        "zones": zones,
    }


def _own_half_xy(pdf: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Positions folded into the low half (y < NET_Y), as seen by the player.

    Teams change ends: a position in the high half is turned by 180° (x and
    y mirrored), so the same place relative to the net and the partner gives
    the same point whichever end the player is at.
    """
    x = pd.to_numeric(pdf["x_m"], errors="coerce").to_numpy(dtype=float)
    y = pd.to_numeric(pdf["y_m"], errors="coerce").to_numpy(dtype=float)
    high = y > NET_Y
    return np.where(high, COURT_WIDTH - x, x), np.where(high, COURT_LENGTH - y, y)


def _compute_surface_grid(pdf: pd.DataFrame) -> float:
    """Share (0-100) of the player's own half where he spent >= SURFACE_MIN_S.

    Fixed grid of SURFACE_CELL_M cells over one half (positions folded into
    it, so changing ends is not covering the court); bounded to 100 %.
    """
    cell = SURFACE_CELL_M
    nx, ny = int(round(COURT_WIDTH / cell)), int(round(NET_Y / cell))
    x, y = _own_half_xy(pdf)
    ok = np.isfinite(x) & np.isfinite(y)
    # A position on the far line or the net still falls in the last cell
    xs = np.clip(x[ok] // cell, 0, nx - 1).astype(int)
    ys = np.clip(y[ok] // cell, 0, ny - 1).astype(int)
    frames_per_cell = np.bincount(xs * ny + ys, minlength=nx * ny)
    covered = int(np.sum(frames_per_cell >= SURFACE_MIN_S * FPS))
    return round(min(100.0, covered / (nx * ny) * 100), 1)


def _position_timeline(pdf: pd.DataFrame, step: float = 30.0) -> list[dict]:
    """Mean distance to the net every *step* seconds, as a zone 0-3.

    zone 3 = at the net, 1.5 = mid-court (5 m), 0 = back wall (10 m).  Read
    from the distance to the net, so it does not depend on which end the
    player's team is playing (teams change ends during a match), even within
    a slice where they change.  A slice with no tracking between the first
    and last tracked ones is kept with ``None`` so the chart shows the gap.
    """
    if pdf.empty:
        return []
    t = pd.to_numeric(pdf["t"], errors="coerce").to_numpy(dtype=float)
    dist = np.abs(pd.to_numeric(pdf["y_m"], errors="coerce").to_numpy(dtype=float) - NET_Y)
    ok = np.isfinite(t) & np.isfinite(dist)
    t, dist = t[ok], np.minimum(dist[ok], NET_Y)
    if not len(t):
        return []
    points: list[dict] = []
    for t0 in np.arange(0.0, float(t.max()) + step, step):
        in_slice = (t >= t0) & (t < t0 + step)
        if in_slice.any():
            d = float(dist[in_slice].mean())
            zone = round(3.0 * (1.0 - d / NET_Y), 1)
            points.append({"time": _fmt_time_tick(t0), "zone": zone, "dist_net_m": round(d, 1)})
        elif points:
            points.append({"time": _fmt_time_tick(t0), "zone": None, "dist_net_m": None})
    while points and points[-1]["zone"] is None:
        points.pop()
    return points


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


def heatmap_replay(pf: pd.DataFrame, player: str, duration_s: float) -> dict | None:
    """Where the player stood over time, for the Heatmap replay.

    His positions, folded into his own half like the coverage, are counted on
    the 0.5 m grid of the surface, in ``HEAT_REPLAY_BINS`` equal slices of the
    video (by frame, like ``duration_s``).  Each visited cell lists its
    ``[slice, seconds]`` pairs (slices without time are left out), so summing
    the slices before a moment gives the heatmap of the match up to then.
    None when the player has no tracked position.
    """
    pdf = pf[pf["player"] == player]
    if pdf.empty or not duration_s or duration_s <= 0 or "frame" not in pdf.columns:
        return None
    x, y = _own_half_xy(pdf)
    t = pd.to_numeric(pdf["frame"], errors="coerce").to_numpy(dtype=float) / FPS
    ok = np.isfinite(x) & np.isfinite(y) & np.isfinite(t)
    if not ok.any():
        return None
    cell = SURFACE_CELL_M
    nx, ny = int(round(COURT_WIDTH / cell)), int(round(NET_Y / cell))
    bin_s = duration_s / HEAT_REPLAY_BINS
    xs = np.clip(x[ok] // cell, 0, nx - 1).astype(int)
    ys = np.clip(y[ok] // cell, 0, ny - 1).astype(int)
    bins = np.clip(t[ok] // bin_s, 0, HEAT_REPLAY_BINS - 1).astype(int)
    frames = np.zeros((nx * ny, HEAT_REPLAY_BINS))
    np.add.at(frames, (xs * ny + ys, bins), 1)
    cells = []
    for k in np.flatnonzero(frames.sum(axis=1)):
        row = frames[k] / FPS
        cells.append({
            "x": round((k // ny + 0.5) * cell, 2),
            "y": round((k % ny + 0.5) * cell, 2),
            "s": [[int(i), round(float(row[i]), 2)] for i in np.flatnonzero(row)],
        })
    return {"bin_s": round(bin_s, 3), "bins": HEAT_REPLAY_BINS, "cells": cells}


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
