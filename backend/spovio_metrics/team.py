"""Team tab: partner distance, formation, effort split."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _distance_m, _fmt_time_tick
from .constants import PARTNER_DIST_MAX, PARTNER_DIST_MIN, SPRINT_SPEED_THRESHOLD, TEAM_PLAYERS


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
    d1 = _distance_m(pf[pf["player"] == p1])
    d2 = _distance_m(pf[pf["player"] == p2])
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
