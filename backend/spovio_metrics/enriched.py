"""Metrics from the optional enriched CSVs (hits_rich, net_passes, ...)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from .common import _safe_float
from .constants import PLAYER_TEAM, TEAM_PLAYERS


def player_id(value: Any) -> str:
    """Normalize a player id from any CSV: 'J1', 1, '1', '1.0' -> 'J1'."""
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return ""
    s = str(value).strip()
    if s.upper().startswith("J"):
        return s.upper()
    try:
        return f"J{int(float(s))}"
    except ValueError:
        return s


def _is_player(series: pd.Series, player: str) -> pd.Series:
    return series.map(player_id) == player


def _truthy(series: pd.Series) -> pd.Series:
    """Booleans that may have been read as text ('True', 'false', '1', ...)."""
    if series.dtype == bool:
        return series
    return series.map(lambda v: str(v).strip().lower() in ("true", "1", "yes"))


def _parse_clock(value: Any) -> float:
    """'01:23.40' -> 83.4 seconds (NaN when unparsable)."""
    try:
        minutes, seconds = str(value).split(":")
        return int(minutes) * 60 + float(seconds)
    except (ValueError, TypeError):
        return float("nan")


def _player_hits(hits_rich: pd.DataFrame, player: str) -> pd.DataFrame:
    mask = _is_player(hits_rich["player"], player) if "player" in hits_rich.columns else False
    if "kind" in hits_rich.columns:
        mask = mask & (hits_rich["kind"] == "hit")
    return hits_rich[mask]


def _exchanges_per_rally(net_passes: pd.DataFrame, rallies: pd.DataFrame | None) -> pd.Series:
    """Number of net passes in each rally.

    ``n`` in net_passes is a match-wide counter, so passes are assigned to
    rallies by time.  Without timing information, fall back to n resets.
    """
    if (
        rallies is not None and not rallies.empty
        and {"start_s", "end_s"} <= set(rallies.columns)
        and "time" in net_passes.columns
    ):
        t = net_passes["time"].map(_parse_clock).to_numpy(dtype=float)
        counts = []
        for start, end in zip(
            pd.to_numeric(rallies["start_s"], errors="coerce"),
            pd.to_numeric(rallies["end_s"], errors="coerce"),
        ):
            n = int(np.sum((t >= start) & (t <= end)))
            if n > 0:
                counts.append(n)
        return pd.Series(counts, dtype=float)
    if "n" in net_passes.columns:
        return net_passes.groupby((net_passes["n"] == 1).cumsum())["n"].max()
    return pd.Series([len(net_passes)], dtype=float)


def compute_enriched(
    hits_rich: pd.DataFrame | None,
    net_passes: pd.DataFrame | None,
    player_hand: pd.DataFrame | None,
    players_stats: pd.DataFrame | None,
    serves_selected: pd.DataFrame | None,
    rallies: pd.DataFrame | None,
    hits: pd.DataFrame,
    player: str,
) -> dict:
    """Compute all 10 enriched metrics from optional CSVs.

    Player ids differ between CSVs ('J1', 1, '1.0'); they are all normalized
    with player_id() before comparing.
    """
    result: dict[str, Any] = {}
    team = PLAYER_TEAM[player]
    opp_players = TEAM_PLAYERS["B" if team == "A" else "A"]
    rich = _player_hits(hits_rich, player) if hits_rich is not None else None

    # ---- 1. Forehand vs Backhand % ----
    fh_bh = {"forehand_pct": 0, "backhand_pct": 0, "hand": ""}
    if rich is not None and player_hand is not None and "player" in player_hand.columns:
        hand_row = player_hand[_is_player(player_hand["player"], player)]
        dominant = str(hand_row.iloc[0]["hand"]).upper() if not hand_row.empty else ""
        fh_bh["hand"] = dominant
        if not rich.empty and "swing_hand" in rich.columns and dominant:
            swings = rich["swing_hand"].dropna().astype(str).str.upper()
            total = len(swings)
            if total > 0:
                forehand = int((swings == dominant).sum())
                fh_bh["forehand_pct"] = round(forehand / total * 100, 1)
                fh_bh["backhand_pct"] = round((total - forehand) / total * 100, 1)
    result["forehand_backhand"] = fh_bh

    # ---- 2. Power ratio (speed_after / speed_before) ----
    power = {"avg_ratio": 0, "max_ratio": 0, "accelerating_pct": 0}
    if rich is not None and not rich.empty and {"speed_before", "speed_after"} <= set(rich.columns):
        sb = pd.to_numeric(rich["speed_before"], errors="coerce")
        sa = pd.to_numeric(rich["speed_after"], errors="coerce")
        valid = (sb > 0.5) & sa.notna()
        if valid.any():
            ratios = (sa[valid] / sb[valid]).values
            power["avg_ratio"] = round(float(np.mean(ratios)), 2)
            power["max_ratio"] = round(float(np.max(ratios)), 2)
            power["accelerating_pct"] = round(float(np.sum(ratios > 1.0)) / len(ratios) * 100, 1)
    result["power_ratio"] = power

    # ---- 3. Targeting (who targets whom) ----
    targeting: dict[str, Any] = {"targets": {}, "targeted_by": {}}
    if net_passes is not None and not net_passes.empty and {"sender", "receiver"} <= set(net_passes.columns):
        senders = net_passes["sender"].map(player_id)
        receivers = net_passes["receiver"].map(player_id)
        sent = senders == player
        received = receivers == player
        for opp in opp_players:
            targeting["targets"][opp] = int((sent & (receivers == opp)).sum())
            targeting["targeted_by"][opp] = int((received & (senders == opp)).sum())
        # Share of the balls sent to an opponent: the two shares add up to 100
        total_sent = sum(targeting["targets"].values())
        if total_sent > 0:
            targeting["targets_pct"] = {
                k: round(v / total_sent * 100, 1) for k, v in targeting["targets"].items()
            }
    result["targeting"] = targeting

    # ---- 4. Rally end reasons ----
    rally_endings: dict[str, int] = {}
    if rallies is not None and "end_reason" in rallies.columns:
        counts = rallies["end_reason"].value_counts().to_dict()
        rally_endings = {str(k): int(v) for k, v in counts.items()}
    result["rally_endings"] = rally_endings

    # ---- 5. Match serves ----
    # *rallies* are the match points: match_serves is the player's service
    # points, the same number as the Service tab total.  The AI's warm-up
    # label is not used (every detected serve is match play), so
    # warmup_serves stays 0 (kept for API compatibility).
    warmup = {"warmup_serves": 0, "match_serves": 0}
    servers = (
        rallies["server"].map(player_id)
        if rallies is not None and "server" in rallies.columns else None
    )
    if servers is not None:
        warmup["match_serves"] = int((servers == player).sum())
    elif serves_selected is not None and "serve_player" in serves_selected.columns:
        warmup["match_serves"] = int(_is_player(serves_selected["serve_player"], player).sum())
    result["warmup_filter"] = warmup

    # ---- 6. Side performance (deuce vs advantage) ----
    # The player's service points by side: deuce + advantage = match_serves
    side_perf = {"deuce_rallies": 0, "advantage_rallies": 0}
    if servers is not None and "side" in rallies.columns:
        own_sides = rallies.loc[servers == player, "side"].value_counts().to_dict()
        side_perf["deuce_rallies"] = int(own_sides.get("right", 0))
        side_perf["advantage_rallies"] = int(own_sides.get("left", 0))
        rcv_sides = rallies.loc[servers.isin(opp_players), "side"].value_counts().to_dict()
        side_perf["receiving_deuce"] = int(rcv_sides.get("right", 0))
        side_perf["receiving_advantage"] = int(rcv_sides.get("left", 0))
    result["side_performance"] = side_perf

    # ---- 7. Contact quality (ball_wrist distance) ----
    contact = {"avg_distance_m": 0, "clean_hit_pct": 0, "total_analyzed": 0}
    if rich is not None and "ball_wrist" in rich.columns:
        bw = pd.to_numeric(rich["ball_wrist"], errors="coerce").dropna()
        if len(bw) > 0:
            contact["avg_distance_m"] = round(float(bw.mean()), 3)
            contact["clean_hit_pct"] = round(float((bw < 0.5).sum()) / len(bw) * 100, 1)
            contact["total_analyzed"] = int(len(bw))
    result["contact_quality"] = contact

    # ---- 8. Rally length (net passes per rally) ----
    rally_length = {"avg_exchanges": 0, "max_exchanges": 0, "short_pct": 0, "long_pct": 0}
    if net_passes is not None and not net_passes.empty:
        exchanges = _exchanges_per_rally(net_passes, rallies)
        if len(exchanges) > 0:
            rally_length["avg_exchanges"] = round(float(exchanges.mean()), 1)
            rally_length["max_exchanges"] = int(exchanges.max())
            rally_length["short_pct"] = round(float((exchanges <= 3).sum()) / len(exchanges) * 100, 1)
            rally_length["long_pct"] = round(float((exchanges > 6).sum()) / len(exchanges) * 100, 1)
    result["rally_length"] = rally_length

    # ---- 9. Team repeat (double touches) ----
    team_repeat = {"count": 0, "pct": 0}
    if rich is not None and "team_repeat" in rich.columns and len(rich) > 0:
        repeats = int(_truthy(rich["team_repeat"].fillna(False)).sum())
        team_repeat["count"] = repeats
        team_repeat["pct"] = round(repeats / len(rich) * 100, 1)
    result["team_repeat"] = team_repeat

    # ---- 10. Speed P98 (from pre-computed stats) ----
    speed_p98 = {"speed_p98_kmh": 0, "sprints_gt_5ms": 0}
    if players_stats is not None and not players_stats.empty and "player" in players_stats.columns:
        row = players_stats[_is_player(players_stats["player"], player)]
        if not row.empty:
            speed_p98["speed_p98_kmh"] = round(_safe_float(row.iloc[0].get("speed_p98_kmh")), 1)
            speed_p98["sprints_gt_5ms"] = int(_safe_float(row.iloc[0].get("sprints_gt_5ms")))
    result["speed_p98"] = speed_p98

    return result
