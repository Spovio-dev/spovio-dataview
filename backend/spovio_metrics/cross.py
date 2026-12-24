"""Metrics fusing several CSVs (reaction time, hit zone, fatigue, ...)."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .common import _pct, _safe_float
from .constants import FPS, PLAYER_TEAM
from .events import EventSeq, FrameIndex


def compute_cross_csv(
    fidx: FrameIndex,
    seq: EventSeq,
    rallies: pd.DataFrame | None,
    match_rallies: pd.DataFrame | None,
    outcomes: list[dict],
    ball: pd.DataFrame | None,
    player: str,
) -> dict:
    """Cross-CSV fusion analytics combining 2+ data sources.

    *rallies* (warm-up included) feed the physical metrics (fatigue);
    *match_rallies* / *outcomes* feed the point-based ones.
    """
    result: dict[str, Any] = {}
    team = PLAYER_TEAM[player]
    own_hits = [k for k in range(seq.n) if seq.is_hit(k) and seq.in_rally[k] and seq.player[k] == player]

    # ---- Reaction time: opponent hit -> player starts accelerating ----
    reaction_times: list[float] = []
    for k in range(seq.n):
        if not (seq.is_hit(k) and seq.in_rally[k]) or PLAYER_TEAM[seq.player[k]] == team:
            continue
        hf = seq.frame[k]
        after = fidx.window(player, hf, hf + 15)
        if len(after) < 3:
            continue
        speeds = pd.to_numeric(after["speed_ms"], errors="coerce").to_numpy(dtype=float)
        frames = after["frame"].to_numpy(dtype=float)
        for j in range(1, len(speeds)):
            if speeds[j] > speeds[0] + 0.5:
                reaction_times.append((frames[j] - hf) / FPS)
                break
    result["reaction_time"] = {
        "avg_s": round(float(np.mean(reaction_times)), 2) if reaction_times else 0,
        "min_s": round(float(np.min(reaction_times)), 2) if reaction_times else 0,
        "max_s": round(float(np.max(reaction_times)), 2) if reaction_times else 0,
        "samples": len(reaction_times),
    }

    # ---- Hit zone: player position at each of his hits ----
    net_zone = mid_zone = back_zone = 0
    for k in own_hits:
        f = seq.frame[k]
        pos = fidx.window(player, f - 2, f + 2)
        if pos.empty:
            continue
        y = pos["y_m"].iloc[0]
        if 7.5 < y < 12.5:
            net_zone += 1
        elif (team == "A" and y < 5) or (team == "B" and y > 15):
            back_zone += 1
        else:
            mid_zone += 1
    total_zone = net_zone + mid_zone + back_zone
    result["hit_zone"] = {
        "net_pct": _pct(net_zone, total_zone),
        "mid_pct": _pct(mid_zone, total_zone),
        "back_pct": _pct(back_zone, total_zone),
    }

    # ---- Net approach win rate (same outcomes as match_stats) ----
    net_approaches = net_wins = 0
    for o in outcomes:
        pr = fidx.window(player, o["start_frame"], o["end_frame"])
        if pr.empty:
            continue
        if int(pr["y_m"].between(7.5, 12.5).sum()) > 5:
            net_approaches += 1
            if o["winning_team"] == team:
                net_wins += 1
    result["net_approach"] = {
        "total": net_approaches,
        "wins": net_wins,
        "win_pct": _pct(net_wins, net_approaches),
    }

    # ---- Fatigue: mean speed per rally, first half vs second half ----
    if rallies is not None and not rallies.empty:
        speeds_per_rally: list[float] = []
        for _, r in rallies.sort_values("start_frame").iterrows():
            pr = fidx.window(player, _safe_float(r.get("start_frame")), _safe_float(r.get("end_frame")))
            if len(pr) > 5:
                speeds_per_rally.append(float(pd.to_numeric(pr["speed_ms"], errors="coerce").mean()))
        speeds_per_rally = [s for s in speeds_per_rally if math.isfinite(s)]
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

    # ---- Ball height: highest point of the ball in the 30 frames after each hit ----
    if ball is not None and not ball.empty and "Z_m" in ball.columns:
        ball_sorted = ball.assign(frame=pd.to_numeric(ball["frame"], errors="coerce")).sort_values("frame")
        bframes = ball_sorted["frame"].to_numpy(dtype=float)
        bz = pd.to_numeric(ball_sorted["Z_m"], errors="coerce").to_numpy(dtype=float)
        heights: list[float] = []
        for k in own_hits:
            hf = seq.frame[k]
            lo = int(np.searchsorted(bframes, hf, side="left"))
            hi = int(np.searchsorted(bframes, hf + 30, side="right"))
            arc = bz[lo:hi]
            if len(arc) and np.any(np.isfinite(arc)):
                heights.append(float(np.nanmax(arc)))
        high_count = sum(1 for h in heights if h > 3.0)
        result["ball_height"] = {
            "avg_max_m": round(float(np.mean(heights)), 2) if heights else 0,
            "high_ball_pct": _pct(high_count, len(heights)),
            "total_analyzed": len(heights),
        }
    else:
        result["ball_height"] = {"avg_max_m": 0, "high_ball_pct": 0, "total_analyzed": 0}

    # ---- Serve+1: what the server does in the second after serving ----
    if match_rallies is not None and not match_rallies.empty:
        served = match_rallies[match_rallies["server"].astype(str) == player]
        post_speeds: list[float] = []
        to_net = 0
        for _, r in served.iterrows():
            sf = _safe_float(r.get("start_frame"))
            post = fidx.window(player, sf + 25, sf + 50)
            pre = fidx.window(player, sf, sf + 10)
            if len(post) > 0 and len(pre) > 0:
                post_speed = float(pd.to_numeric(post["speed_ms"], errors="coerce").mean())
                if math.isfinite(post_speed):
                    post_speeds.append(post_speed)
                pre_y = float(pre["y_m"].mean())
                post_y = float(post["y_m"].mean())
                if team == "A" and post_y > pre_y + 1:
                    to_net += 1
                elif team == "B" and post_y < pre_y - 1:
                    to_net += 1
        result["serve_plus_one"] = {
            "avg_speed_kmh": round(float(np.mean(post_speeds)) * 3.6, 1) if post_speeds else 0,
            "net_approach_pct": _pct(to_net, len(served)),
        }
    else:
        result["serve_plus_one"] = {"avg_speed_kmh": 0, "net_approach_pct": 0}

    return result
