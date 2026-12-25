"""Intensity tab: effort distribution, sprints, load, accelerations."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _fmt_time, _fmt_time_tick, _frame_dt, _pct_parts, _smoothed_speed
from .constants import (
    ACCEL_SMOOTH_FRAMES,
    COURT_LENGTH,
    COURT_WIDTH,
    DEFAULT_WEIGHT_KG,
    DT,
    FPS,
    INTENSITY_HIGH,
    INTENSITY_LOW,
    MAX_GAP_FRAMES,
    MET_PADEL,
    OFF_COURT_MARGIN_M,
    SPRINT_MIN_FRAMES,
    SPRINT_SPEED_THRESHOLD,
)


def compute_intensity(
    pf: pd.DataFrame,
    effective_s: float,
    player: str,
    weight_kg: float = DEFAULT_WEIGHT_KG,
) -> dict:
    """*effective_s*: ball-in-play time of the video (see rallies.ball_in_play_s)."""
    pdf = pf[pf["player"] == player].copy()
    pdf["speed_ms"] = pd.to_numeric(pdf["speed_ms"], errors="coerce")
    pdf["t"] = pd.to_numeric(pdf["t"], errors="coerce")

    # A missing speed is unknown, not a stop: it is left out (it counted as
    # 0 m/s, i.e. "faible" time and a big speed change in the load)
    speeds = pdf["speed_ms"].dropna().values

    # --- intensity distribution ---
    total = len(speeds) or 1
    low = int(np.sum(speeds < INTENSITY_LOW))
    high = int(np.sum(speeds > INTENSITY_HIGH))
    med = total - low - high
    # Shares of time that add up to exactly 100
    dist = _pct_parts({"faible": low, "moyen": med, "eleve": high}) if len(speeds) else {
        "faible": 0, "moyen": 0, "eleve": 0,
    }

    # --- sprints ---
    sprints_data = _detect_sprints(pdf)

    # --- effective time ---
    total_s = float(pdf["t"].max()) if len(pdf) else 0.0
    effective_s = min(effective_s, total_s)
    effective_min = round(effective_s / 60.0)
    total_min = round(total_s / 60.0)

    # --- player load ---
    # Raw: sum of absolute speed changes. Normalize to ~200-350 range for typical padel.
    in_play = pdf[pdf["in_play"] == True]["speed_ms"].values  # noqa: E712
    diffs = np.abs(np.diff(in_play))
    diffs = diffs[np.isfinite(diffs)]  # only changes between two measured frames
    raw_load = float(np.sum(diffs))
    # Per minute of measured play: a load rate, not a match total
    play_minutes = len(diffs) * DT / 60.0 if len(diffs) > 0 else 1.0
    # Normalize: raw_load scaled to ~200-350 range for a typical match
    # Raw load for 16 min is ~5000, for 50 min effective it would be ~15000
    # Target: 250 for average intensity → scale factor = 250 / (raw/play_min * eff_min)
    load_per_min = raw_load / play_minutes if play_minutes > 0 else 0
    player_load = round(load_per_min * 0.8, 1)  # ~0.8 gives ~200-350 range
    player_load = max(0.0, min(500.0, player_load))

    # --- calories (the MET of padel applies to the whole session) ---
    calories = round(MET_PADEL * weight_kg * total_s / 3600.0)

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
    # Detected, measured and capped on the smoothed speed (same one as the
    # Position tab's max speed): a one-frame tracking jump is not a sprint.
    smooth = _smoothed_speed(pdf["speed_ms"])
    speeds = np.nan_to_num(smooth, nan=0.0)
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
                "max_speed_ms": float(np.nanmax(smooth[start:end], initial=0.0)),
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

    Tracking errors make the position jump for a few frames (sometimes behind
    the back wall), which gave impossible peaks (-12 to -17 m/s²).  So the
    speed is first taken on a 0.5 s rolling median (ACCEL_SMOOTH_FRAMES) and
    positions outside the court are dropped; the timeline and the peaks use
    that same series.
    """
    speeds = pd.to_numeric(pdf["speed_ms"], errors="coerce").to_numpy(dtype=float).copy()
    if {"x_m", "y_m"} <= set(pdf.columns):
        x = pd.to_numeric(pdf["x_m"], errors="coerce").to_numpy(dtype=float)
        y = pd.to_numeric(pdf["y_m"], errors="coerce").to_numpy(dtype=float)
        m = OFF_COURT_MARGIN_M
        off_court = (x < -m) | (x > COURT_WIDTH + m) | (y < -m) | (y > COURT_LENGTH + m)
        speeds[off_court] = np.nan
    speeds = (
        pd.Series(speeds)
        .rolling(ACCEL_SMOOTH_FRAMES, center=True, min_periods=ACCEL_SMOOTH_FRAMES)
        .median()
        .to_numpy()
    )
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
        pd.Series(accel).rolling(window=25, center=True, min_periods=13).mean().to_numpy()
    )

    if not np.any(np.isfinite(accel_smooth)):
        return [], dict(empty_peak), dict(empty_peak)

    # One point per slice: the strongest acceleration and the strongest
    # deceleration of the slice (not their mean), so the peaks below are
    # points of the chart.  Slices are widened (multiples of 5 s, ~25 points)
    # rather than skipped, so no slice is dropped.
    max_t = times[-1] if len(times) else 0
    step = max(5.0, float(np.ceil(max_t / 25.0 / 5.0) * 5.0))
    timeline = []
    t_pairs = times[:-1]
    peak_acc_idx = int(np.nanargmax(accel_smooth))
    peak_dec_idx = int(np.nanargmin(accel_smooth))
    peak_acc_tick = peak_dec_tick = ""
    for t0 in np.arange(0, max_t + step, step):
        mask = (t_pairs >= t0) & (t_pairs < t0 + step)
        if not np.any(mask):
            continue
        chunk = accel_smooth[mask]
        if not np.any(np.isfinite(chunk)):
            continue
        tick = _fmt_time_tick(t0)
        timeline.append({
            "time": tick,
            "acc": round(max(float(np.nanmax(chunk)), 0.0), 1),
            "dec": round(min(float(np.nanmin(chunk)), 0.0), 1),
        })
        if t0 <= t_pairs[peak_acc_idx] < t0 + step:
            peak_acc_tick = tick
        if t0 <= t_pairs[peak_dec_idx] < t0 + step:
            peak_dec_tick = tick

    peak_accel = {
        "value": round(float(accel_smooth[peak_acc_idx]), 1),
        "time": _fmt_time(times[peak_acc_idx]),
        "tick": peak_acc_tick,  # chart point holding the peak
    }
    peak_decel = {
        "value": round(float(accel_smooth[peak_dec_idx]), 1),
        "time": _fmt_time(times[peak_dec_idx]),
        "tick": peak_dec_tick,
    }

    return timeline, peak_accel, peak_decel
