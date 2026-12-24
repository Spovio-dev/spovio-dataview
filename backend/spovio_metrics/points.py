"""Point-based metrics: contribution, serve & return, match statistics."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _opponent, _partner, _pct, _safe_float
from .constants import FPS, NET_Y, PLAYER_TEAM, SHOT_ERRORS, TEAM_PLAYERS
from .events import EventSeq, _clearance_after, judge_shot


def compute_contribution(outcomes: list[dict], player: str) -> dict:
    """How the points the player was on court for were won and lost.

    Built on compute_rally_outcomes, so it always agrees with match_stats.

    - positive: points won by the team where this player hit the team's last
      ball (his own winner, or an opponent error on his ball)
    - negative: points lost on this player's own error
    - how_you_win / how_you_lose: breakdown of the team's points won / lost
      (each sums to 100)

    Points whose call rests on a doubtful AI detection (``sure`` False) are
    credited to nobody: they appear as ``uncertain_pct``.
    """
    empty = {
        "positive_pct": 0.0,
        "negative_pct": 0.0,
        "how_you_lose": {
            "net_errors_pct": 0.0,
            "wall_errors_pct": 0.0,
            "partner_errors_pct": 0.0,
            "opponent_winners_pct": 0.0,
            "uncertain_pct": 0.0,
        },
        "how_you_win": {
            "winners_pct": 0.0,
            "partner_winners_pct": 0.0,
            "opponent_errors_pct": 0.0,
            "uncertain_pct": 0.0,
        },
        "points_played": 0,
        "points_won": 0,
        "points_lost": 0,
        "uncertain_points": 0,
    }
    if not outcomes:
        return empty

    team = PLAYER_TEAM[player]
    partner = _partner(player)
    total = len(outcomes)
    won = [o for o in outcomes if o["winning_team"] == team]
    lost = [o for o in outcomes if o["winning_team"] != team]
    won_sure = [o for o in won if o["sure"]]
    lost_sure = [o for o in lost if o["sure"]]

    # Points won: by a winner of ours (last hitter is us) or an opponent fault
    my_winners = sum(1 for o in won_sure if o["end_kind"] == "winner" and o["last_hitter"] == player)
    partner_winners = sum(1 for o in won_sure if o["end_kind"] == "winner" and o["last_hitter"] == partner)
    opp_errors = len(won_sure) - my_winners - partner_winners
    induced = sum(
        1 for o in won_sure
        if o["end_kind"] != "winner" and o["team_last_hitter"].get(team) == player
    )

    # Points lost: by a fault of ours (last hitter is us) or an opponent winner
    my_net = sum(
        1 for o in lost_sure
        if o["last_hitter"] == player and o["end_kind"] in ("net", "own_side")
    )
    my_wall = sum(
        1 for o in lost_sure
        if o["last_hitter"] == player and o["end_kind"] in ("wall", "out")
    )
    partner_errors = sum(
        1 for o in lost_sure if o["end_kind"] != "winner" and o["last_hitter"] == partner
    )
    opp_winners = len(lost_sure) - my_net - my_wall - partner_errors

    return {
        "positive_pct": _pct(my_winners + induced, total),
        "negative_pct": _pct(my_net + my_wall, total),
        "how_you_lose": {
            "net_errors_pct": _pct(my_net, len(lost)),
            "wall_errors_pct": _pct(my_wall, len(lost)),
            "partner_errors_pct": _pct(partner_errors, len(lost)),
            "opponent_winners_pct": _pct(opp_winners, len(lost)),
            "uncertain_pct": _pct(len(lost) - len(lost_sure), len(lost)),
        },
        "how_you_win": {
            "winners_pct": _pct(my_winners, len(won)),
            "partner_winners_pct": _pct(partner_winners, len(won)),
            "opponent_errors_pct": _pct(opp_errors, len(won)),
            "uncertain_pct": _pct(len(won) - len(won_sure), len(won)),
        },
        "points_played": total,
        "points_won": len(won),
        "points_lost": len(lost),
        "uncertain_points": total - len(won_sure) - len(lost_sure),
    }


def compute_serve_returns(
    rallies: pd.DataFrame | None,
    seq: EventSeq,
    outcomes: list[dict],
    second_serves: set[int],
    player: str,
) -> dict:
    """Serve and return metrics for a player (match rallies only)."""
    empty = {
        "serve": {
            "total": 0,
            "avg_speed_kmh": 0.0,
            "max_speed_kmh": 0.0,
            "winners_pct": 0.0,
            "first_serve_pct": 0.0,
            "second_serve_count": 0,
            "faults_detected": 0,
            "aiming": {"t_pct": 0, "body_pct": 0, "wall_pct": 0},
        },
        "returns": {
            "total": 0,
            "errors_pct": 0.0,
            "types": {"flat_pct": 0, "short_lob_pct": 0, "long_lob_pct": 0},
        },
    }
    if rallies is None or rallies.empty:
        return empty

    team = PLAYER_TEAM[player]
    by_start = {o["start_frame"]: o for o in outcomes}

    # ---- SERVE stats ----
    served = rallies[rallies["server"].astype(str) == player]
    serve_total = len(served)
    serve_speeds: list[float] = []
    serve_winners = 0
    aim_t = aim_body = aim_wall = 0
    second_serve_count = 0

    for _, rally in served.iterrows():
        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        if int(_safe_float(rally.get("rally"), -1)) in second_serves:
            second_serve_count += 1
        lo, hi = seq.span(sf, ef)
        mine = [k for k in range(lo, hi) if seq.event[k] == "player_hit" and seq.player[k] == player]
        if not mine:
            continue

        serve_pos = mine[0]  # first hit by the server = the serve
        speed = _safe_float(seq.speed_out[serve_pos])
        if speed > 0:
            serve_speeds.append(speed)

        # Service winner: the serve is the only shot and the server's team won
        o = by_start.get(sf)
        if (
            o is not None
            and o["sure"]
            and o["hitters"] == [player]
            and o["winning_team"] == team
        ):
            serve_winners += 1

        # Serve aiming: first floor_bounce after the serve
        for k in range(serve_pos + 1, min(hi, serve_pos + 10)):
            if seq.event[k] == "floor_bounce":
                bx = _safe_float(seq.x[k])
                if 4.0 <= bx <= 6.0:
                    aim_t += 1
                elif bx < 1.0 or bx > 9.0:
                    aim_wall += 1
                else:
                    aim_body += 1
                break
            if seq.event[k] == "player_hit":
                break

    serve_avg_speed = round(float(np.mean(serve_speeds)) * 3.6, 1) if serve_speeds else 0.0
    serve_max_speed = round(float(np.max(serve_speeds)) * 3.6, 1) if serve_speeds else 0.0
    aim_total = aim_t + aim_body + aim_wall

    # 1st / 2nd serve: a 2nd-serve rally means one unrecorded 1st-serve fault
    faults_detected = second_serve_count
    total_attempts = serve_total + faults_detected
    first_serve_in = serve_total - second_serve_count
    first_serve_pct = round(first_serve_in / max(total_attempts, 1) * 100, 1)

    serve_data = {
        "total": serve_total,
        "avg_speed_kmh": serve_avg_speed,
        "max_speed_kmh": serve_max_speed,
        "winners_pct": _pct(serve_winners, serve_total),
        "first_serve_pct": first_serve_pct,
        "second_serve_count": second_serve_count,
        "faults_detected": faults_detected,
        "aiming": {
            "t_pct": _pct(aim_t, aim_total),
            "body_pct": _pct(aim_body, aim_total),
            "wall_pct": _pct(aim_wall, aim_total),
        },
    }

    # ---- RETURN stats ----
    # The return is the receiving team's first shot; it counts for the player
    # only when he is the one who returned (not his partner's first ball).
    opp_served = rallies[rallies["server"].astype(str).isin(TEAM_PLAYERS[_opponent(team)])]
    team_players = TEAM_PLAYERS[team]
    return_total = return_errors = 0
    flat_returns = short_lob = long_lob = 0

    for _, rally in opp_served.iterrows():
        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        lo, hi = seq.span(sf, ef)
        ours = [k for k in range(lo, hi) if seq.event[k] == "player_hit" and seq.player[k] in team_players]
        if not ours or seq.player[ours[0]] != player:
            continue
        ret_pos = ours[0]
        return_total += 1

        # Lob = high ball over the net (clearance read on the net_crossing row)
        if _clearance_after(seq, ret_pos) > 2.0:
            landed_y = None
            for k in range(ret_pos + 1, min(hi, ret_pos + 10)):
                if seq.event[k] == "floor_bounce":
                    landed_y = _safe_float(seq.y[k])
                    break
                if seq.event[k] == "player_hit":
                    break
            if landed_y is not None and abs(landed_y - NET_Y) > 5.0:
                long_lob += 1
            else:
                short_lob += 1
        else:
            flat_returns += 1

        ret = judge_shot(seq, ret_pos, team, end_frame=ef + FPS)
        if ret.sure and ret.kind in SHOT_ERRORS:
            return_errors += 1

    ret_total_types = flat_returns + short_lob + long_lob
    return_data = {
        "total": return_total,
        "errors_pct": _pct(return_errors, return_total),
        "types": {
            "flat_pct": _pct(flat_returns, ret_total_types),
            "short_lob_pct": _pct(short_lob, ret_total_types),
            "long_lob_pct": _pct(long_lob, ret_total_types),
        },
    }

    return {"serve": serve_data, "returns": return_data}


def compute_match_stats(outcomes: list[dict], second_serves: set[int]) -> dict:
    """Grand-Slam-style team-level match statistics (from compute_rally_outcomes)."""
    if not outcomes:
        return {}

    results = []
    for o in outcomes:
        results.append({
            "serving_team": o["serving_team"],
            "winning_team": o["winning_team"],
            "is_2nd_serve": o["rally"] in second_serves,
            # Only shot of the point is the serve (ace if won, serve fault if
            # lost) -- unless the AI may have missed the return
            "is_ace": o["hitters"] == [o["server"]] and o["sure"],
        })

    total_points = len(results)
    stats: dict = {}

    for team in ["A", "B"]:
        opp = _opponent(team)
        points_won = sum(1 for r in results if r["winning_team"] == team)

        serve_pts = [r for r in results if r["serving_team"] == team]
        serve_won = sum(1 for r in serve_pts if r["winning_team"] == team)

        ret_pts = [r for r in results if r["serving_team"] == opp]
        ret_won = sum(1 for r in ret_pts if r["winning_team"] == team)

        first_s = [r for r in serve_pts if not r["is_2nd_serve"]]
        second_s = [r for r in serve_pts if r["is_2nd_serve"]]
        first_s_won = sum(1 for r in first_s if r["winning_team"] == team)
        second_s_won = sum(1 for r in second_s if r["winning_team"] == team)

        first_r = [r for r in ret_pts if not r["is_2nd_serve"]]
        second_r = [r for r in ret_pts if r["is_2nd_serve"]]
        first_r_won = sum(1 for r in first_r if r["winning_team"] == team)
        second_r_won = sum(1 for r in second_r if r["winning_team"] == team)

        aces = sum(1 for r in serve_pts if r["is_ace"] and r["winning_team"] == team)
        double_faults = sum(1 for r in second_s if r["is_ace"] and r["winning_team"] != team)

        streak = max_streak = 0
        for r in results:
            if r["winning_team"] == team:
                streak += 1
                max_streak = max(max_streak, streak)
            else:
                streak = 0

        svc_games = ret_games = 0
        cur = None
        for r in results:
            if r["serving_team"] != cur:
                cur = r["serving_team"]
                if cur == team:
                    svc_games += 1
                else:
                    ret_games += 1

        def p(n: int, d: int) -> int:
            return round(n / max(d, 1) * 100)

        stats[team] = {
            "points_won": points_won, "points_total": total_points,
            "points_won_pct": p(points_won, total_points),
            "serve_won": serve_won, "serve_total": len(serve_pts),
            "serve_won_pct": p(serve_won, len(serve_pts)),
            "return_won": ret_won, "return_total": len(ret_pts),
            "return_won_pct": p(ret_won, len(ret_pts)),
            "longest_streak": max_streak,
            "aces": aces, "double_faults": double_faults,
            "first_serve_won": first_s_won, "first_serve_total": len(first_s),
            "first_serve_won_pct": p(first_s_won, len(first_s)),
            "second_serve_won": second_s_won, "second_serve_total": len(second_s),
            "second_serve_won_pct": p(second_s_won, len(second_s)),
            "service_games": svc_games,
            "first_return_won": first_r_won, "first_return_total": len(first_r),
            "first_return_won_pct": p(first_r_won, len(first_r)),
            "second_return_won": second_r_won, "second_return_total": len(second_r),
            "second_return_won_pct": p(second_r_won, len(second_r)),
            "return_games": ret_games,
        }

    return stats


def compute_point_confidence(outcomes: list[dict]) -> dict:
    """How many points rest on a doubtful AI detection, and why."""
    reasons: dict[str, int] = {}
    for o in outcomes:
        if not o["sure"]:
            reasons[o["doubt"]] = reasons.get(o["doubt"], 0) + 1
    uncertain = sum(reasons.values())
    return {
        "points": len(outcomes),
        "uncertain": uncertain,
        "uncertain_pct": _pct(uncertain, len(outcomes)),
        "reasons": dict(sorted(reasons.items(), key=lambda kv: (-kv[1], kv[0]))),
    }
