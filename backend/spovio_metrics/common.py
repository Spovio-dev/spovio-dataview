"""Small numeric / formatting helpers shared by every metric."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .constants import (
    BACK_ZONE_M, FPS, MAX_GAP_FRAMES, NET_Y, NET_ZONE_M, PLAYER_TEAM, SPEED_SMOOTH_FRAMES, TEAM_PLAYERS,
)


def _safe_float(v: Any, default: float = 0.0) -> float:
    try:
        f = float(v)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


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


def _opponent(team: str) -> str:
    return "B" if team == "A" else "A"


def _partner(player: str) -> str:
    p1, p2 = TEAM_PLAYERS[PLAYER_TEAM[player]]
    return p2 if player == p1 else p1


def _team_half(team: str) -> str:
    """Half a team starts in: "low" (y < NET_Y) for team A, "high" for team B.

    Teams change ends during a match, so this is only a fallback when the
    hitter's tracked position is unknown (see EventSeq.set_hitter_halves).
    """
    return "low" if team == "A" else "high"


def _on_own_side(y: float, half: str) -> bool:
    """True if court coordinate *y* lies in *half* ("low": y < NET_Y, "high": y > NET_Y)."""
    # bool(): numpy comparisons return np.bool_, which breaks `is False` checks
    return bool(y < NET_Y) if half == "low" else bool(y > NET_Y)


def _wall_on_own_side(event: str, y: float, half: str) -> bool | None:
    """Is the wall hit by *event* in *half*? None when it cannot be told."""
    if event == "wall_Y0":
        return half == "low"
    if event == "wall_Y20":
        return half == "high"
    if math.isfinite(y):
        return _on_own_side(y, half)
    return None


def _frame_dt(frames: np.ndarray) -> np.ndarray:
    """Seconds covered by each row, derived from consecutive frame numbers.

    Rows are expected one per frame; a run of missing rows is capped at
    MAX_GAP_FRAMES so a long tracking loss is not counted as movement.
    """
    frames = np.asarray(frames, dtype=float)
    if len(frames) == 0:
        return np.zeros(0)
    gaps = np.diff(frames, prepend=frames[0] - 1)
    gaps = np.nan_to_num(gaps, nan=1.0)
    return np.clip(gaps, 0, MAX_GAP_FRAMES) / FPS


def _num_col(df: pd.DataFrame, col: str) -> np.ndarray:
    """Column as a float array (NaN-filled when the column is absent)."""
    if col not in df.columns:
        return np.full(len(df), np.nan)
    return pd.to_numeric(df[col], errors="coerce").to_numpy(dtype=float)


def _distance_m(pdf: pd.DataFrame) -> float:
    """Distance covered (m) = sum of speed x time actually covered by each row."""
    if pdf.empty:
        return 0.0
    speeds = pd.to_numeric(pdf["speed_ms"], errors="coerce").fillna(0.0).to_numpy(dtype=float)
    frames = pd.to_numeric(pdf["frame"], errors="coerce").to_numpy(dtype=float)
    return float(np.sum(speeds * _frame_dt(frames)))


def _pct(n: float, d: float, ndigits: int = 1) -> float:
    return round(n / max(d, 1) * 100, ndigits)


def _pct_parts(counts: dict[str, int]) -> dict[str, int]:
    """Whole percentages of *counts* that add up to exactly 100 (largest remainder)."""
    total = sum(counts.values())
    if total <= 0:
        return {k: 0 for k in counts}
    raw = {k: v * 100 / total for k, v in counts.items()}
    parts = {k: int(v) for k, v in raw.items()}
    for k in sorted(raw, key=lambda k: raw[k] - parts[k], reverse=True)[: 100 - sum(parts.values())]:
        parts[k] += 1
    return parts


def _court_zone(dist_net: float) -> str:
    """"net", "mid" or "back" from the distance to the net, whatever the end."""
    if dist_net < NET_ZONE_M:
        return "net"
    if dist_net < BACK_ZONE_M:
        return "mid"
    return "back"


ROLE_LABELS = {"net": "FILET", "mid": "MI-COURT", "back": "FOND DE COURT"}


def _smoothed_speed(speeds: Any) -> np.ndarray:
    """Speeds (m/s) on a centred rolling median: removes one-frame tracking jumps."""
    s = pd.Series(pd.to_numeric(pd.Series(speeds), errors="coerce").to_numpy(dtype=float))
    return s.rolling(SPEED_SMOOTH_FRAMES, center=True, min_periods=SPEED_SMOOTH_FRAMES).median().to_numpy()
