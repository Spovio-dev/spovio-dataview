"""Rally outcomes — the single source of truth for who won each point."""

from __future__ import annotations

import pandas as pd

from .common import _opponent, _safe_float
from .constants import COURT_WIDTH, FPS, PLAYER_TEAM, SHOT_ERRORS
from .events import EventSeq, FrameIndex, judge_shot


def select_match_rallies(
    rallies: pd.DataFrame | None,
    serves_selected: pd.DataFrame | None,
) -> pd.DataFrame | None:
    """Keep match-phase rallies (drop warm-up) when serves_selected says so.

    Rallies rebuilt from serves_all (end_reason == "estimated") are match play.
    Without phase information every rally is kept.
    """
    if rallies is None or rallies.empty:
        return rallies
    if (
        serves_selected is None
        or "phase" not in serves_selected.columns
        or "rally" not in serves_selected.columns
        or "rally" not in rallies.columns
    ):
        return rallies
    match_rows = serves_selected[serves_selected["phase"] == "match"]
    match_nums = set(
        pd.to_numeric(match_rows["rally"], errors="coerce").dropna().astype(int).tolist()
    )
    rally_nums = pd.to_numeric(rallies["rally"], errors="coerce")
    keep = rally_nums.isin(match_nums)
    if "end_reason" in rallies.columns:
        keep |= rallies["end_reason"] == "estimated"
    return rallies[keep].reset_index(drop=True)


def compute_rally_outcomes(rallies: pd.DataFrame | None, seq: EventSeq) -> list[dict]:
    """Resolve every rally once: last shot, how it ended and which team won.

    The last in-rally hit decides the point: if it is a fault (net, own half,
    opponents' glass directly, out) the other team wins, otherwise the hitter's
    team wins (the opponents could not return it).  When the ball came back
    over the net, the opponents returned it with a hit the AI missed: they win
    the point (``end_kind`` "missed_hit").

    ``sure`` is False when the call rests on a doubtful detection (``doubt``
    says which, see judge_shot).  Such points count in the score but are not
    credited to a player (winners, errors).
    """
    outcomes: list[dict] = []
    if rallies is None or rallies.empty:
        return outcomes

    for _, rally in rallies.sort_values("start_frame").iterrows():
        sf = _safe_float(rally.get("start_frame"))
        ef = _safe_float(rally.get("end_frame"))
        if sf == 0 and ef == 0:
            continue
        lo, hi = seq.span(sf, ef)
        hit_pos = [k for k in range(lo, hi) if seq.is_hit(k) and seq.in_rally[k]]
        if not hit_pos:
            continue

        last = hit_pos[-1]
        last_hitter = str(seq.player[last])
        last_team = PLAYER_TEAM[last_hitter]
        # Allow the landing to be recorded shortly after the segment end
        shot = judge_shot(seq, last, last_team, end_frame=ef + FPS)
        if shot.kind in SHOT_ERRORS:
            end_kind, winning_team = shot.kind, _opponent(last_team)
        elif shot.kind == "came_back":
            end_kind, winning_team = "missed_hit", _opponent(last_team)
        else:
            end_kind, winning_team = "winner", last_team

        hitters = [str(seq.player[k]) for k in hit_pos]
        team_last_hitter: dict[str, str] = {}
        for h in hitters:
            team_last_hitter[PLAYER_TEAM[h]] = h

        server = str(rally.get("server", ""))
        outcomes.append({
            "rally": int(_safe_float(rally.get("rally"), -1)),
            "start_frame": sf,
            "end_frame": ef,
            "server": server,
            "serving_team": PLAYER_TEAM.get(server, ""),
            "hit_positions": hit_pos,
            "hitters": hitters,
            "last_hitter": last_hitter,
            "last_team": last_team,
            "end_kind": end_kind,
            "winning_team": winning_team,
            "team_last_hitter": team_last_hitter,
            "sure": shot.sure,
            "doubt": shot.doubt,
        })
    return outcomes


def detect_second_serves(rallies: pd.DataFrame | None, fidx: FrameIndex) -> set[int]:
    """Rally numbers played on a 2nd serve (position-based heuristic).

    The server changes court side after every point.  If the same server
    serves twice in a row from the same side, the first serve was a fault the
    pipeline did not record as a rally, so this rally is a 2nd serve.
    """
    second: set[int] = set()
    if rallies is None or rallies.empty:
        return second
    prev_server = None
    prev_side = None
    for _, rally in rallies.sort_values("start_frame").iterrows():
        srv = str(rally.get("server", ""))
        sf = _safe_float(rally.get("start_frame"))
        nearby = fidx.window(srv, sf - 10, sf + 10)
        if nearby.empty:
            prev_server, prev_side = srv, None
            continue
        x = pd.to_numeric(nearby["x_m"], errors="coerce").iloc[0]
        cur_side = "R" if x >= COURT_WIDTH / 2 else "L"
        if srv == prev_server and prev_side is not None and cur_side == prev_side:
            second.add(int(_safe_float(rally.get("rally"), -1)))
        prev_server, prev_side = srv, cur_side
    return second
