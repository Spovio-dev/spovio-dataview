"""Team tab: partner distance, formation, effort split."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _distance_m, _fmt_time_tick, _pct_parts
from .constants import (
    BACK_ZONE_M, EFFORT_SPRINT_PRIOR, NET_Y, NET_ZONE_M, PARTNER_DIST_MAX, PARTNER_DIST_MIN, TEAM_PLAYERS,
)
from .intensity import _detect_sprints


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

    # Formation, from the distance to the net (teams change ends)
    d1 = (merged["y_m_1"] - NET_Y).abs()
    d2 = (merged["y_m_2"] - NET_Y).abs()
    both_fond = (d1 >= BACK_ZONE_M) & (d2 >= BACK_ZONE_M)
    at_least_one_filet = (d1 < NET_ZONE_M) | (d2 < NET_ZONE_M)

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
        "optimal_band_m": [PARTNER_DIST_MIN, PARTNER_DIST_MAX],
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
    """No partner data: every value is missing (None), never a fake 0 or 50/50."""
    none2 = {p1: None, p2: None}
    return {
        "sync_score": None,
        "avg_distance_m": None,
        "formation_def_pct": None,
        "formation_off_pct": None,
        "distance_timeline": [],
        "optimal_band_m": [PARTNER_DIST_MIN, PARTNER_DIST_MAX],
        "zone_distribution": {"optimal_5_7m": None, "too_far_7m": None, "too_close_5m": None},
        "effort_split": dict(none2),
        "effort_details": {
            "frappes": dict(none2),
            "distance": dict(none2),
            "sprints": dict(none2),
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
    frappes = _pct_parts({p1: s1, p2: s2})

    # Distance
    d1 = _distance_m(pf[pf["player"] == p1])
    d2 = _distance_m(pf[pf["player"] == p2])
    distance = _pct_parts({p1: d1, p2: d2})

    # Sprints: the same sprints as the Intensity tab (smoothed speed, at least
    # SPRINT_MIN_FRAMES above the threshold), not frames above the threshold
    sp1 = _detect_sprints(pf[pf["player"] == p1])["count"]
    sp2 = _detect_sprints(pf[pf["player"] == p2])["count"]
    sprints = _pct_parts({p1: sp1, p2: sp2})

    # Overall: mean of the shares.  A share of no shots or no distance
    # (0 vs 0 counts as 0 % for both) is left out.  The sprint share is
    # always counted, pulled towards 50/50 by EFFORT_SPRINT_PRIOR sprints
    # added to each partner: no sprint gives 50/50, a handful (1 vs 0) shows
    # no real imbalance, many keep their weight, and one more sprint never
    # lowers a player's share.
    parts = []
    if s1 + s2 > 0:
        parts.append(frappes[p1])
    if d1 + d2 > 0:
        parts.append(distance[p1])
    k = EFFORT_SPRINT_PRIOR
    parts.append((sp1 + k) / (sp1 + sp2 + 2 * k) * 100)
    overall_1 = round(sum(parts) / len(parts))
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
        # Partners never tracked together: not measured
        return {"avg_dist_m": None, "x_spread_m": None, "y_spread_m": None,
                "both_net_pct": None, "both_back_pct": None}
    merged["dist"] = np.sqrt((merged["x1"] - merged["x2"]) ** 2 + (merged["y1"] - merged["y2"]) ** 2)
    merged["x_spread"] = (merged["x1"] - merged["x2"]).abs()
    merged["y_spread"] = (merged["y1"] - merged["y2"]).abs()
    n = len(merged)
    d1 = (merged["y1"] - NET_Y).abs()
    d2 = (merged["y2"] - NET_Y).abs()
    both_net = int(((d1 < NET_ZONE_M) & (d2 < NET_ZONE_M)).sum())
    both_back = int(((d1 >= BACK_ZONE_M) & (d2 >= BACK_ZONE_M)).sum())
    return {
        "avg_dist_m": round(float(merged["dist"].mean()), 2),
        "x_spread_m": round(float(merged["x_spread"].mean()), 2),
        "y_spread_m": round(float(merged["y_spread"].mean()), 2),
        "both_net_pct": round(both_net / n * 100, 1),
        "both_back_pct": round(both_back / n * 100, 1),
    }
