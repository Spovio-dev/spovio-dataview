"""Shots tab: speeds, trajectories, landing map, best shots."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _fmt_time, _reclassify_floor_bounce, _safe_float
from .constants import PLAYER_TEAM, TEAM_PLAYERS
from .events import EventSeq, _clearance_after


def compute_shots(
    hits: pd.DataFrame,
    player: str,
    seq: EventSeq | None = None,
) -> dict:
    if seq is None:
        seq = EventSeq(hits)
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

    # --- bounce -> hit delay (time available to play the ball) ---
    delays = _bounce_to_hit_times(hits, player)
    if delays:
        delay_avg = round(float(np.mean(delays)), 2)
        delay_min = round(float(np.min(delays)), 2)
    else:
        delay_avg = 0.0
        delay_min = 0.0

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

    # --- average height over net (from the net_crossing after each hit) ---
    clearances = [
        c for c in (_clearance_after(seq, hits.index.get_loc(idx)) for idx in player_hits.index)
        if c > 0
    ]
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
        "bounce_to_hit_avg_s": delay_avg,
        "bounce_to_hit_min_s": delay_min,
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


def _bounce_to_hit_times(hits: pd.DataFrame, player: str) -> list[float]:
    """Delay between the ball's previous bounce/net crossing and the player's hit.

    This is the time the player had to play the ball — not a reaction time
    (see compute_cross_csv["reaction_time"] for that).
    """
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
