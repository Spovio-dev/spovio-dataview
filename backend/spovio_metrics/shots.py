"""Shots tab: speeds, shot status, trajectories, landing map, best shots."""

from __future__ import annotations

import math
import numpy as np
import pandas as pd

from .common import _fmt_time, _pct_parts, _safe_float
from .constants import COURT_WIDTH, NET_Y, PLAYER_TEAM, SHOT_ERRORS, TEAM_PLAYERS
from .events import EventSeq, _clearance_after, judge_shot

# Status of a shot, shared by the Position (Statut des frappes, Valides vs
# Fautes), Shots (trajectories) and Summary tabs
SHOT_STATUS = (
    "rebond_sol", "retour_direct", "balle_au_filet", "directe_vitre", "dehors",
    "faute_service", "incertain",
)
VALID_STATUS = ("rebond_sol", "retour_direct")
FAULT_STATUS = ("balle_au_filet", "directe_vitre", "dehors", "faute_service")
STATUS_LABELS = {
    "rebond_sol": "Rebond au sol",
    "retour_direct": "Retour direct",
    "balle_au_filet": "Balle au filet",
    "directe_vitre": "Directe vitre",
    "dehors": "Dehors",
    # Missed 1st serve (rallies.split_first_serve_faults) whose kind of fault
    # the AI could not see
    "faute_service": "Faute de service",
    "incertain": "Non déterminé",
}
_ERROR_STATUS = {"net": "balle_au_filet", "own_side": "balle_au_filet", "wall": "directe_vitre", "out": "dehors"}


def _in_play_status(kind: str) -> str:
    return "retour_direct" if kind == "returned" else "rebond_sol"


def shot_calls(
    seq: EventSeq, outcomes: list[dict], player: str, serve_faults: list[dict] | None = None,
) -> dict[int, str]:
    """Status of each counted hit of *player* (position in *seq* -> status).

    Built on the points rule (compute_rally_outcomes): the last shot of a point
    gets the call that decided the point, so a player's faults are exactly the
    points lost on his errors.  An earlier shot was played on: it was in play.
    A call resting on a doubtful detection is "incertain", like the uncertain
    points.  Without rally outcomes each hit is judged on its own.
    """
    team = PLAYER_TEAM[player]
    last = {o["hit_positions"][-1]: o for o in outcomes}
    # A missed 1st serve is a sure fault (the same player served again from
    # the same side); its kind is kept when the AI saw it clearly
    missed_serve = {f["hit_positions"][0]: f for f in serve_faults or []}
    calls: dict[int, str] = {}
    for k in range(seq.n):
        if not (seq.is_hit(k) and seq.in_rally[k] and seq.player[k] == player):
            continue
        f = missed_serve.get(k)
        if f is not None:
            # The fault is sure (the same player served again); the ball the
            # AI saw end it (net, own side, glass, out) gives its kind, even
            # on a doubtful detection.  Only an unseen kind stays
            # "faute_service" (the ball was seen landing in, or nothing).
            calls[k] = _ERROR_STATUS.get(f["end_kind"], "faute_service")
            continue
        shot = judge_shot(seq, k, team)
        o = last.get(k)
        if o is not None:
            if o["end_kind"] in SHOT_ERRORS:
                calls[k] = _ERROR_STATUS[o["end_kind"]] if o["sure"] else "incertain"
            elif not o["sure"]:
                # A doubtful ending (winner on a doubtful bounce, ball that
                # came back over the net with no hit seen): not determined
                calls[k] = "incertain"
            else:
                calls[k] = _in_play_status(shot.kind)
        elif outcomes:
            calls[k] = _in_play_status(shot.kind)
        elif shot.kind in SHOT_ERRORS:
            calls[k] = _ERROR_STATUS[shot.kind] if shot.sure else "incertain"
        else:
            calls[k] = _in_play_status(shot.kind)
    return calls


def compute_shots(
    hits: pd.DataFrame,
    player: str,
    seq: EventSeq | None = None,
    outcomes: list[dict] | None = None,
    serve_faults: list[dict] | None = None,
) -> dict:
    if seq is None:
        seq = EventSeq(hits)
    calls = shot_calls(seq, outcomes or [], player, serve_faults)
    first_serve_faults = sum(1 for f in serve_faults or [] if f["server"] == player)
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

    # --- shot status: valid / faults / undetermined ---
    status_counts = {s: 0 for s in SHOT_STATUS}
    for status in calls.values():
        status_counts[status] += 1
    status_pct = _pct_parts(status_counts)

    trajectories = _trajectories(hits, player, calls)
    target_map = _target_map(hits, player, calls, seq)
    best_shots = _best_shots(hits, player, calls)

    # --- possession (player hits vs team hits) ---
    team = PLAYER_TEAM[player]
    team_players = TEAM_PLAYERS[team]
    team_hits_total = len(hits[
        (hits["event"] == "player_hit") & (hits["player"].isin(team_players))
        & (in_rally_mask == True)  # noqa: E712
    ])
    possession_pct = round(total / team_hits_total * 100, 1) if team_hits_total else None

    # --- hit aiming (from target_map X positions, seen by the hitter) ---
    # Facing the net from the low half, the hitter's right is the small x
    # (RIGHT_IS_LOW_X_IN_LOW_HALF); from the high half it is the large x: the
    # same shot gets the same direction from both ends of the court.
    if target_map:
        aim_x = [t["x"] if t["hitter_half"] == "low" else COURT_WIDTH - t["x"] for t in target_map]
        drive = sum(1 for x in aim_x if x < 3.5)       # to his right
        backhand = sum(1 for x in aim_x if x > 6.5)    # to his left
        center = len(target_map) - drive - backhand
        aim = _pct_parts({"drive": drive, "backhand": backhand, "center": center})
        hit_aiming = {
            "drive_side_pct": aim["drive"],
            "backhand_side_pct": aim["backhand"],
            "center_pct": aim["center"],
        }
    else:
        hit_aiming = {"drive_side_pct": None, "backhand_side_pct": None, "center_pct": None}

    # --- average height over net (from the net_crossing after each hit) ---
    clearances = [
        c for c in (_clearance_after(seq, hits.index.get_loc(idx)) for idx in player_hits.index)
        if c > 0
    ]
    avg_height_over_net = round(float(np.mean(clearances)), 2) if clearances else None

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
        "status_counts": status_counts,
        "status_pct": status_pct,
        "valid_pct": sum(status_pct[s] for s in VALID_STATUS),
        "fault_pct": sum(status_pct[s] for s in FAULT_STATUS),
        "uncertain_pct": status_pct["incertain"],
        "fault_count": sum(status_counts[s] for s in FAULT_STATUS),
        # Missed 1st serves among the faults (not points: the 2nd serve follows)
        "first_serve_faults": first_serve_faults,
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


def _shown_end(status: str, x: float, y: float) -> tuple[float, float]:
    """Where to draw a shot's end.  A "balle au filet" never crossed the net
    (into the net, or back down on the hitter's own side): it is drawn on the
    net, not where it fell, which the views mirror into the opponents' half."""
    if status == "balle_au_filet":
        return x, NET_Y
    return x, y


_END_EVENTS = ("floor_bounce", "wall_Y0", "wall_Y20", "wall_X0", "wall_X10", "net_hit", "player_hit")


def _kmh_or_none(speed_ms) -> float | None:
    """A ball speed in km/h, None when unknown (or capped as a tracking error)."""
    v = _safe_float(speed_ms, math.nan)
    return round(v * 3.6, 1) if math.isfinite(v) else None


def _row_xy(row: pd.Series) -> tuple[float, float] | None:
    """Court position of an event row, None when it is not known.

    A hit without a ball position (a volley the 3D track lost) is placed at
    the hitter, where the ball met the racket.  A missing value is never read
    as 0: that drew shots into the (0, 0) corner.
    """
    for kx, ky in (("X", "Y"), ("player_X", "player_Y")):
        x, y = _safe_float(row.get(kx), math.nan), _safe_float(row.get(ky), math.nan)
        if math.isfinite(x) and math.isfinite(y) and not (x == 0 and y == 0):
            return x, y
        if row.get("event") != "player_hit":
            break  # only a hit falls back to its player's position
    return None


def _next_impact(
    hits: pd.DataFrame, pos: int, status: str, horizon: int,
) -> tuple[pd.Series, tuple[float, float]] | None:
    """The shot's next impact within *horizon* rows after the hit, with its position.

    A ball that touched the net but went on (net cord, the shot is in play)
    lands after the net_hit: its impact is the next bounce/glass/hit, not the
    net.  Only a "balle au filet" ends on the net.  An impact without a known
    position is skipped for the next one.
    """
    net = None
    for fwd in range(1, min(len(hits) - pos, horizon)):
        candidate = hits.iloc[pos + fwd]
        ev = candidate["event"]
        if ev not in _END_EVENTS:
            continue
        xy = _row_xy(candidate)
        if xy is None:
            continue
        if ev == "net_hit" and status != "balle_au_filet":
            if net is None:
                net = (candidate, xy)
            continue
        return candidate, xy
    return net


def _trajectories(hits: pd.DataFrame, player: str, calls: dict[int, str]) -> list[dict]:
    """One segment per counted hit: from the hit to the ball's next impact."""
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]
    trajs = []
    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        row = hits.iloc[pos]
        start = _row_xy(row)
        if start is None:
            continue
        sx, sy = start

        status = calls.get(pos, "incertain")
        end = _next_impact(hits, pos, status, 15)
        if end is None:
            continue  # no impact with a known position: nothing true to draw
        ex, ey = _shown_end(status, *end[1])
        trajs.append({
            "startX": round(sx, 2),
            "startY": round(sy, 2),
            "endX": round(ex, 2),
            "endY": round(ey, 2),
            "type": status,
            "speed_kmh": _kmh_or_none(row.get("speed_out_ms")),
            "is_fault": status in FAULT_STATUS,
            "t_s": round(_safe_float(row.get("t_s")), 2),
        })
    return trajs


def _target_map(
    hits: pd.DataFrame, player: str, calls: dict[int, str], seq: EventSeq,
) -> list[dict]:
    """Where each shot lands (its next impact), with the shot's status, the
    half the hitter stood in ("low": y < NET_Y) and the time of the hit
    (``t_s``, as in the trajectories, for the replay)."""
    team = PLAYER_TEAM[player]
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ]
    targets = []
    for idx in player_hits.index:
        pos = hits.index.get_loc(idx)
        status = calls.get(pos, "incertain")
        nxt = _next_impact(hits, pos, status, 10)
        if nxt is not None:
            tx, ty = _shown_end(status, *nxt[1])
            targets.append({
                "x": max(0.3, min(9.7, round(tx, 2))),
                "y": max(0.3, min(19.7, round(ty, 2))),
                "type": status,
                "is_fault": status in FAULT_STATUS,
                "hitter_half": seq.hitter_half(pos, team),
                "t_s": round(_safe_float(hits.iloc[pos].get("t_s")), 2),
            })
    return targets


def _best_shots(hits: pd.DataFrame, player: str, calls: dict[int, str]) -> list[dict]:
    """Top 5 shots by speed, named by their status."""
    in_rally_mask = hits.get("in_rally", True)
    player_hits = hits[
        (hits["event"] == "player_hit") & (hits["player"] == player)
        & (in_rally_mask == True)  # noqa: E712
    ].copy()
    player_hits["speed_out_ms"] = pd.to_numeric(player_hits["speed_out_ms"], errors="coerce")
    top = player_hits.nlargest(5, "speed_out_ms")

    best = []
    for rank, (idx, row) in enumerate(top.iterrows(), 1):
        speed = _safe_float(row.get("speed_out_ms")) * 3.6
        name = STATUS_LABELS[calls.get(hits.index.get_loc(idx), "incertain")]
        best.append({
            "rank": rank,
            "name": name,
            "speed_kmh": round(speed, 1),
            "time": _fmt_time(_safe_float(row.get("t_s"))),
            "description": f"{name} à {round(speed)} km/h",
        })
    return best
