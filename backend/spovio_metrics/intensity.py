"""Intensity tab: effort distribution, sprints, load, accelerations."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _fmt_time, _fmt_time_tick, _frame_dt
from .constants import (
    DEFAULT_WEIGHT_KG,
    DT,
    FPS,
    INTENSITY_HIGH,
    INTENSITY_LOW,
    MAX_GAP_FRAMES,
    MET_PADEL,
    SPRINT_MIN_FRAMES,
    SPRINT_SPEED_THRESHOLD,
)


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
    """Detect sprint sequences (speed above threshold for SPRINT_MIN_FRAMES+ frames).

    A tracking gap longer than MAX_GAP_FRAMES splits a sequence, and distances
    use the time actually covered by each row.
    """
    speeds = pdf["speed_ms"].fillna(0.0).to_numpy(dtype=float)
    frames = pd.to_numeric(pdf["frame"], errors="coerce").to_numpy(dtype=float)
    dt = _frame_dt(frames)
    gap_break = np.zeros(len(speeds), dtype=bool)
    if len(frames) > 1:
        gap_break[1:] = np.nan_to_num(np.diff(frames), nan=1.0) > MAX_GAP_FRAMES
    is_sprint = speeds > SPRINT_SPEED_THRESHOLD

    sprints = []

    def close(start: int, end: int) -> None:
        if end - start >= SPRINT_MIN_FRAMES:
            sprints.append({
                "duration_s": round(float(np.sum(dt[start:end])), 2),
                "distance_m": round(float(np.sum(speeds[start:end] * dt[start:end])), 1),
                "max_speed_ms": float(np.max(speeds[start:end])),
            })

    start = None
    for i, s in enumerate(is_sprint):
        if start is not None and (not s or gap_break[i]):
            close(start, i)
            start = None
        if s and start is None:
            start = i
    if start is not None:
        close(start, len(speeds))

    count = len(sprints)
    total_dist = round(sum(s["distance_m"] for s in sprints))
    max_speed = round(max((s["max_speed_ms"] for s in sprints), default=0) * 3.6, 1)

    short = sum(1 for s in sprints if s["duration_s"] <= 1.0)
    medium = sum(1 for s in sprints if 1.0 < s["duration_s"] <= 3.0)
    long_ = count - short - medium

    return {
        "count": count,
        "distance_m": total_dist,
        "max_speed_kmh": max_speed,
        "duration_split": {
            "short_0_1s": round(short / count * 100) if count else 0,
            "long_1_3s": round(medium / count * 100) if count else 0,
            "over_3s": round(long_ / count * 100) if count else 0,
        },
    }


def _acceleration_timeline(pdf: pd.DataFrame) -> tuple[list[dict], dict, dict]:
    """Compute acceleration over time, smoothed.

    Missing speeds are NOT replaced by 0 (that created fake +/-60 m/s² spikes
    at every tracking gap): an acceleration is only computed between two
    measured speeds less than MAX_GAP_FRAMES apart.
    """
    speeds = pd.to_numeric(pdf["speed_ms"], errors="coerce").to_numpy(dtype=float)
    times = pd.to_numeric(pdf["t"], errors="coerce").fillna(0.0).to_numpy(dtype=float)
    frames = pd.to_numeric(pdf["frame"], errors="coerce").to_numpy(dtype=float)
    empty_peak = {"value": 0, "time": "0:00"}

    if len(speeds) < 3:
        return [], dict(empty_peak), dict(empty_peak)

    gaps = np.diff(frames)
    ok = np.isfinite(gaps) & (gaps >= 1) & (gaps <= MAX_GAP_FRAMES)
    with np.errstate(invalid="ignore", divide="ignore"):
        accel = np.where(ok, np.diff(speeds) / (gaps / FPS), np.nan)  # m/s²

    # Rolling mean over 1 s (25 frames), ignoring NaN
    accel_smooth = (
        pd.Series(accel).rolling(window=25, center=True, min_periods=5).mean().to_numpy()
    )

    # Resample every 5 s
    max_t = times[-1] if len(times) else 0
    step = 5.0
    timeline = []
    t_pairs = times[:-1]
    for t0 in np.arange(0, max_t + step, step):
        mask = (t_pairs >= t0) & (t_pairs < t0 + step)
        if not np.any(mask):
            continue
        chunk = accel_smooth[mask]
        pos = chunk[chunk > 0]
        neg = chunk[chunk < 0]
        timeline.append({
            "time": _fmt_time_tick(t0),
            "acc": round(float(np.mean(pos)), 2) if len(pos) else 0.0,
            "dec": round(float(np.mean(neg)), 2) if len(neg) else 0.0,
        })

    if not np.any(np.isfinite(accel_smooth)):
        return timeline, dict(empty_peak), dict(empty_peak)

    peak_acc_idx = int(np.nanargmax(accel_smooth))
    peak_dec_idx = int(np.nanargmin(accel_smooth))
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
