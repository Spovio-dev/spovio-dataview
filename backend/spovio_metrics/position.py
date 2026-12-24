"""Position tab: distance, speed, coverage, zones, shot status."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _distance_m, _fmt_time_tick, _reclassify_floor_bounce, _safe_float
from .constants import COURT_LENGTH, COURT_WIDTH, NET_Y, PLAYER_TEAM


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
    distance_m = _distance_m(pdf)
    distance_km = round(distance_m / 1000.0, 2)

    # --- speed ---
    valid_speed = pdf.loc[pdf["speed_ms"].notna() & (pdf["speed_ms"] > 0), "speed_ms"]
    speed_max_kmh = round(float(valid_speed.max()) * 3.6, 1) if len(valid_speed) else 0.0
    in_play_speed = pdf.loc[
        (pdf["in_play"] == True) & pdf["speed_ms"].notna() & (pdf["speed_ms"] > 0),  # noqa: E712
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
    in_play_rows = pdf[pdf["in_play"] == True]  # noqa: E712
    if len(in_play_rows):
        dist_net = round(float((in_play_rows["y_m"] - NET_Y).abs().mean()), 1)
    else:
        dist_net = 10.0

    # --- position timeline ---
    timeline = _position_timeline(pdf)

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
        highlight = "Excellente couverture en zone de transition"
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
