"""compute_all: prepares the data once and runs every metric."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .constants import BALL_SPEED_MAX_KMH, FPS, PLAYER_SLOT, PLAYER_SPEED_MAX_KMH, PLAYER_TEAM
from .cross import compute_cross_csv
from .enriched import compute_enriched, player_id
from .events import EventSeq, FrameIndex, _mark_in_rally
from .intensity import compute_intensity
from .points import (
    compute_contribution, compute_match_stats, compute_point_confidence, compute_serve_returns,
)
from .position import _heatmap_cells, _performance_score, compute_position, heatmap_replay
from .rallies import (
    ball_in_play_s, compute_rally_outcomes, detect_second_serves, played_on_hits,
    select_match_rallies,
    split_first_serve_faults,
)
from .nosound import hits_without_sound, sound_was_missing
from .shots import compute_shots
from .summary import _compute_targeting_score, compute_radar, compute_summary
from .team import compute_team, compute_team_coordination


def _prepare_hits(hits: pd.DataFrame, events: pd.DataFrame | None) -> pd.DataFrame:
    """Unify hits_events (+ all_events ball events) into one frame-sorted table.

    The new pipeline format has a ``kind`` column and no ``event`` column; its
    hits are merged with the ball events of all_events.  Both formats end up
    with the same columns, sorted by frame with a 0..n-1 index.
    """
    hits = hits.copy()
    if "event" not in hits.columns:
        if "kind" in hits.columns:
            hits = hits[hits["kind"].isin(["hit", "hit_unconfirmed"])].copy()
        hits["event"] = "player_hit"
        # Rename speed columns to match expected names
        if "speed_after" in hits.columns and "speed_out_ms" not in hits.columns:
            hits = hits.rename(columns={"speed_after": "speed_out_ms", "speed_before": "speed_in_ms"})
        # Map ball_X/ball_Y → X/Y for consistency with all_events
        if "ball_X" in hits.columns and "X" not in hits.columns:
            hits = hits.rename(columns={"ball_X": "X", "ball_Y": "Y"})
        # Normalize player column: 1.0 → "J1", 2.0 → "J2", etc.
        if "player" in hits.columns:
            hits["player"] = hits["player"].apply(
                lambda v: f"J{int(float(v))}" if pd.notna(v) and str(v).replace('.', '', 1).isdigit() else v
            )
        if events is not None and not events.empty:
            events = events.copy()
            # Parse time column → t_s (t_sub is NOT seconds, it's sub-frame counter)
            if "t_s" not in events.columns and "time" in events.columns:
                def _parse_time_str(t):
                    try:
                        parts = str(t).split(":")
                        return int(parts[0]) * 60 + float(parts[1])
                    except Exception:
                        return np.nan
                events["t_s"] = events["time"].apply(_parse_time_str)
            # Keep ALL columns from hits; pandas fills NaN for missing ones
            hits = pd.concat([hits, events], ignore_index=True)

    hits["frame"] = pd.to_numeric(hits["frame"], errors="coerce")
    # Keep the historical ordering of events that share a frame (default sort):
    # shot classification walks events in this order.
    if not hits["frame"].is_monotonic_increasing:
        hits = hits.sort_values("frame")
    hits = hits.reset_index(drop=True)
    # Ensure expected columns exist (absent in some CSV formats)
    for col in ["player", "stroke", "speed_out_ms", "speed_in_ms", "X", "Y", "t_s"]:
        if col not in hits.columns:
            hits[col] = np.nan
    hits["t_s"] = pd.to_numeric(hits["t_s"], errors="coerce")
    for col in ("speed_out_ms", "speed_in_ms"):
        hits[col] = _cap_speed(hits[col], BALL_SPEED_MAX_KMH)
    return hits


def _cap_speed(speed_ms: pd.Series, max_kmh: float) -> pd.Series:
    """Speeds (m/s) above *max_kmh* are tracking errors: read as missing."""
    speed_ms = pd.to_numeric(speed_ms, errors="coerce")
    return speed_ms.where(~(speed_ms * 3.6 > max_kmh))


def _add_far_team_rallies(
    rallies: pd.DataFrame | None,
    serves_all: pd.DataFrame | None,
    pf: pd.DataFrame,
) -> pd.DataFrame | None:
    """Build rallies for servers missing from rallies_selected.

    serves_all may contain serves from teams rejected by the pipeline; each of
    those serves opens an "estimated" rally lasting until the next serve.
    """
    if serves_all is None or serves_all.empty or rallies is None:
        return rallies
    existing_servers = set(rallies["server"].unique()) if not rallies.empty else set()
    missing_servers = set(PLAYER_TEAM) - existing_servers
    if not missing_servers or "serve_player" not in serves_all.columns:
        return rallies

    # Every detected serve is match play (the AI's warm-up label is not used)
    match_serves = serves_all.copy()
    # 'J2', 2, '2' or 2.0: the same player (int('J2') crashed)
    match_serves["server"] = match_serves["serve_player"].apply(player_id)
    far_serves = match_serves[match_serves["server"].isin(missing_servers)].sort_values("frame_hit")
    if far_serves.empty:
        return rallies

    new_rallies = []
    far_list = far_serves.reset_index(drop=True)
    max_frame = int(pf["frame"].max()) if "frame" in pf.columns else 999999
    for i, row in far_list.iterrows():
        sf = int(row["frame_hit"])
        if i + 1 < len(far_list):
            ef = int(far_list.iloc[i + 1]["frame_hit"]) - 1
        else:
            ef = max_frame
        next_rally = rallies[rallies["start_frame"] > sf]
        if not next_rally.empty:
            ef = min(ef, int(next_rally.iloc[0]["start_frame"]) - 1)
        new_rallies.append({
            "rally": int(rallies["rally"].max()) + i + 1 if not rallies.empty else i + 1,
            "server": row["server"],
            "serve_num": int(row.get("num", i + 1)),
            "start_frame": sf,
            "end_frame": ef,
            "start_s": round(sf / FPS, 2),
            "end_s": round(ef / FPS, 2),
            "duration_s": round((ef - sf) / FPS, 2),
            "end_reason": "estimated",
            "team": str(row.get("team", "")),
            "side": str(row.get("side", "")),
        })
    extra = pd.DataFrame(new_rallies)
    rallies = pd.concat([rallies, extra], ignore_index=True)
    return rallies.sort_values("start_frame").reset_index(drop=True)


def compute_all(csvs: dict[str, pd.DataFrame]) -> dict:
    """Compute ALL analytics from loaded CSV dataframes."""
    pf = csvs.get("players_frames")
    hits = csvs.get("hits_events")
    ball = csvs.get("ball3d_xyz")
    events = csvs.get("all_events")
    rallies = csvs.get("rallies_selected")
    heatmap = csvs.get("players_heatmap_cells")
    # Optional enriched CSVs
    hits_rich = csvs.get("hits_rich")
    net_passes = csvs.get("net_passes")
    player_hand = csvs.get("player_hand")
    players_stats = csvs.get("players_stats")
    serves_selected = csvs.get("serves_selected")
    serves_all = csvs.get("serves_all")

    if pf is None or hits is None:
        raise ValueError("players_frames and hits_events CSVs are required")

    # Without the match sound the AI validates no hit: take them from its
    # candidates (ball + swing seen), flagged as less sure
    hits_source = "ai"
    if sound_was_missing(hits):
        hits = hits_without_sound(hits)
        hits_source = "no_sound"
    hits = _prepare_hits(hits, events)
    rallies = _add_far_team_rallies(rallies, serves_all, pf)

    # Ensure numeric types; one row per player per frame, frame-sorted
    pf = pf.copy()
    pf["frame"] = pd.to_numeric(pf["frame"], errors="coerce")
    pf = pf.sort_values("frame", kind="stable").reset_index(drop=True)
    pf["speed_ms"] = _cap_speed(pf.get("speed_ms"), PLAYER_SPEED_MAX_KMH)
    pf["t"] = pd.to_numeric(pf.get("t"), errors="coerce")
    # A file without times: rebuild them from the frame numbers
    pf["t"] = pf["t"].fillna(pf["frame"] / FPS)
    if "in_play" not in pf.columns:
        pf["in_play"] = True
    if rallies is not None and not rallies.empty:
        rallies = rallies.copy()
        rallies["duration_s"] = pd.to_numeric(rallies.get("duration_s"), errors="coerce")

    # --- Filter out-of-rally hits (passes, ball pickups between points) ---
    hits = _mark_in_rally(hits, serves_all)

    # Shared views, computed once and used by every metric
    seq = EventSeq(hits)
    fidx = FrameIndex(pf)
    seq.set_hitter_halves(fidx)  # teams change ends: "own half" follows the hitter
    second_serves = detect_second_serves(rallies, fidx)
    match_rallies = select_match_rallies(rallies, serves_selected)
    outcomes = compute_rally_outcomes(match_rallies, seq)
    # Missed 1st serves recorded as rallies are not points: the 2nd serve follows
    outcomes, serve_faults = split_first_serve_faults(outcomes, seq, fidx)
    second_serves |= {f["second_serve_rally"] for f in serve_faults}
    effective_s = ball_in_play_s(rallies, seq)

    # Hit-based metrics (shots, faults, possession, effort...) count the shots
    # of the match points, the same ones the score and the contribution use:
    # ball pickups between points are left out; missed 1st serves count.
    # The hits of a rally the AI detected that the point cut left out are
    # counted too (in play): the AI saw the rally go on.  The score is not
    # changed by them.
    if outcomes or serve_faults:
        counted = np.zeros(len(hits), dtype=bool)
        counted[[k for o in outcomes + serve_faults for k in o["hit_positions"]]] = True
        counted[played_on_hits(rallies, seq)] = True
        hits["in_rally"] = counted
        seq.in_rally = counted

    # The rallies that are points of the match (one per rally outcome):
    # rally endings, rally length and serve sides count the same points as
    # the score.
    point_rallies = match_rallies
    if outcomes and match_rallies is not None and "rally" in match_rallies.columns:
        point_ids = {o["rally"] for o in outcomes}
        rally_ids = pd.to_numeric(match_rallies["rally"], errors="coerce")
        point_rallies = match_rallies[rally_ids.isin(point_ids)].reset_index(drop=True)

    players = list(PLAYER_TEAM)

    # Match-level stats
    total_frames = int(pf["frame"].max()) if "frame" in pf.columns and pf["frame"].notna().any() else 0
    duration_s = round(total_frames / FPS, 1) if total_frames else 0

    ball_points = len(ball) if ball is not None else 0
    ball_coverage = round(ball_points / total_frames * 100, 1) if total_frames else 0

    # Physical metrics cover the whole video; point-based metrics
    # (contribution, serve, match stats) use the rallies that are points.
    rallies_count = len(rallies) if rallies is not None else 0
    match_rallies_count = len(match_rallies) if match_rallies is not None else 0

    # Per-player computations
    position_data = {}
    intensity_data = {}
    shots_data = {}
    summary_data = {}
    contribution_data = {}
    serve_returns_data = {}
    enriched_data = {}
    radar_data = {}
    player_cards = []

    for p in players:
        pos = compute_position(pf, heatmap, p)
        intens = compute_intensity(pf, effective_s, p)
        sh = compute_shots(hits, p, seq, outcomes, serve_faults)
        contrib = compute_contribution(outcomes, p)
        serve_ret = compute_serve_returns(seq, outcomes, second_serves, p)
        cross = compute_cross_csv(fidx, seq, rallies, outcomes, ball, p)
        sh["hit_zone"] = cross["hit_zone"]
        enriched = compute_enriched(
            hits_rich, net_passes, player_hand, players_stats,
            serves_selected, point_rallies, hits, p,
        )
        summ = compute_summary(pos, intens, sh, serve_ret, p)
        radar = compute_radar(pos, sh, serve_ret, _compute_targeting_score(seq, fidx, ball, p))

        enriched_data[p] = enriched
        radar_data[p] = radar
        position_data[p] = {
            "timeline": pos["timeline"],
            "surface_pct": pos["surface_pct"],
            "dist_to_net_m": pos["dist_to_net_m"],
            "role": pos["role"],
            # Shot status from the Shots tab, so both tabs show the same split
            "total_shots": sh["total"],
            "shot_status": sh["status_pct"],
            "valid_pct": sh["valid_pct"],
            "fault_pct": sh["fault_pct"],
            "uncertain_pct": sh["uncertain_pct"],
            "performance_score": pos["performance_score"],
            "highlight": pos["highlight"],
            "speed_avg_kmh": pos["speed_avg_kmh"],
            "distance_km": pos["distance_km"],
            "speed_max_kmh": pos["speed_max_kmh"],
            "coverage": pos.get("coverage", {}),
            "zones": pos.get("zones", {}),
            "heatmap_cells": _heatmap_cells(heatmap, p),
            "heatmap_replay": heatmap_replay(pf, p, duration_s),
        }
        intensity_data[p] = intens
        intensity_data[p]["reaction_time"] = cross["reaction_time"]
        intensity_data[p]["fatigue"] = cross["fatigue"]
        shots_data[p] = sh
        shots_data[p]["ball_height"] = cross["ball_height"]
        contribution_data[p] = contrib
        contribution_data[p]["net_approach"] = cross["net_approach"]
        serve_returns_data[p] = serve_ret
        serve_returns_data[p]["serve_plus_one"] = cross["serve_plus_one"]
        summary_data[p] = summ

        # Player card for frontend
        dist_net = pos["dist_to_net_m"]
        net_pct = round(100 - dist_net / 10 * 100) if dist_net is not None else None
        player_cards.append({
            "player_slot": PLAYER_SLOT[p],
            "player_name": f"Player {PLAYER_SLOT[p]}",
            "player_id": p,
            "team": PLAYER_TEAM[p],
            "movement_data": {
                "distance_km": pos["distance_km"],
                "max_speed_kmh": pos["speed_max_kmh"],
                "avg_speed_kmh": pos["speed_avg_kmh"],
            },
            "shots_data": {"total_shots": sh["total"]},
            "position_data": {"net_presence_pct": net_pct, "role": pos["role"]},
            "overall_score": pos["performance_score"],
        })

    # Second pass: compute performance scores normalized against match maximums
    match_max = {
        "shots": max((position_data[p]["total_shots"] for p in players), default=1),
        "coverage": max((position_data[p]["surface_pct"] for p in players), default=1),
        "speed": max((position_data[p]["speed_max_kmh"] for p in players), default=1),
    }
    for i, p in enumerate(players):
        pos = position_data[p]
        perf = _performance_score(
            pos["total_shots"], pos["surface_pct"],
            pos["speed_max_kmh"], pos["valid_pct"], match_max,
        )
        position_data[p]["performance_score"] = perf
        summary_data[p]["overall_score"] = perf
        player_cards[i]["overall_score"] = perf

    # Team computations
    team_data = {}
    for t in ["A", "B"]:
        team_data[t] = compute_team(pf, hits, match_rallies, t)
        team_data[t]["coordination"] = compute_team_coordination(pf, t)

    return {
        "analytics": {
            "match_id": "",
            "date": "",
            "venue": "",
            "court": "",
            "duration_s": duration_s,
            "fps": FPS,
            "ball_coverage_pct": ball_coverage,
            "rallies_count": rallies_count,
            "match_rallies_count": match_rallies_count,
            "effective_time_s": round(effective_s),
            "position": position_data,
            "intensity": intensity_data,
            "shots": shots_data,
            "contribution": contribution_data,
            "serve_returns": serve_returns_data,
            "team": team_data,
            "match_stats": compute_match_stats(outcomes, second_serves),
            "point_confidence": compute_point_confidence(outcomes),
            # "no_sound": the hits were chosen without the match sound
            "hits_source": hits_source,
            "summary": summary_data,
            "enriched": enriched_data,
            "radar": radar_data,
        },
        "players": player_cards,
        # Each point as the score counts it, to check the app against the video
        "points": [
            {
                "start_s": round(o["start_frame"] / FPS, 1),
                "server": o["server"],
                "winning_team": o["winning_team"],
                "end_kind": o["end_kind"],
                "last_hitter": o["last_hitter"],
                "sure": o["sure"],
            }
            for o in outcomes
        ],
    }
