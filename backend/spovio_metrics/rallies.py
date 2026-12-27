"""Rally outcomes — the single source of truth for who won each point."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .common import _opponent, _safe_float
from .constants import (
    BALL_IN_PLAY_AFTER_HIT_S, COURT_WIDTH, FPS, PLAY_ON_MAX_GAP_S, PLAY_ON_MIN_HITS,
    PLAYER_TEAM,
    SECOND_SERVE_MAX_GAP_S,
    SERVE_HIT_LEAD_S, SHOT_ERRORS,
)
from .events import EventSeq, FrameIndex, judge_shot


def select_match_rallies(
    rallies: pd.DataFrame | None,
    serves_selected: pd.DataFrame | None,
) -> pd.DataFrame | None:
    """Rallies that are points of the match: all of them.

    The AI pipeline labels some serves "warm-up" (``phase`` column), but that
    label is unreliable (whole matches were cut from their first minutes)
    while its serve detection is trusted: every detected serve opens a match
    point.  *serves_selected* is kept for compatibility.
    """
    return rallies


def _rally_spans(rallies: pd.DataFrame) -> list[tuple[pd.Series, float, float]]:
    """(rally, first frame, last frame) of each rally's hits, in time order.

    The serve hit is recorded up to SERVE_HIT_LEAD_S before the rally's
    start frame, so the window opens that much earlier; it closes before the
    next rally's window, so a point never takes the next point's serve.
    """
    rows = [r for _, r in rallies.sort_values("start_frame").iterrows()]
    lead = SERVE_HIT_LEAD_S * FPS
    starts = [_safe_float(r.get("start_frame")) for r in rows]
    spans = []
    for i, rally in enumerate(rows):
        sf = starts[i]
        ef = _safe_float(rally.get("end_frame"))
        if sf == 0 and ef == 0:
            continue
        if i + 1 < len(rows) and starts[i + 1] > sf:
            ef = min(ef, starts[i + 1] - lead - 1)
        spans.append((rally, sf - lead, ef))
    return spans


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

    # Segments can overlap (a rally rebuilt from serves_all next to a detected
    # one): a hit belongs to one point only, so a point is never counted twice.
    used: set[int] = set()
    for rally, f0, ef in _rally_spans(rallies):
        sf = _safe_float(rally.get("start_frame"))
        lo, hi = seq.span(f0, ef)
        hit_pos = [
            k for k in range(lo, hi)
            if seq.is_hit(k) and seq.in_rally[k] and k not in used
        ]
        if not hit_pos:
            continue
        used.update(hit_pos)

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


def played_on_hits(rallies: pd.DataFrame | None, seq: EventSeq) -> list[int]:
    """Hits of a rally the AI detected that the point cut left out, while play went on.

    The cut (events._mark_in_rally) ends a point at a net touch, a ball out
    or a double bounce, and the AI may miss hits, so its rally can go on
    after the cut.  Those hits are play when they form an exchange: at least
    PLAY_ON_MIN_HITS of them in a row (after the point's own last hits), each
    by the other team at most PLAY_ON_MAX_GAP_S after the previous one.  A
    ball pickup between points is one or two slow hits, or leads into the
    next serve: it is not counted.  Rallies rebuilt from
    serves_all (``end_reason`` "estimated") are left alone, and these hits
    never change the score.
    """
    if rallies is None or rallies.empty:
        return []
    max_gap = PLAY_ON_MAX_GAP_S * FPS
    out: list[int] = []
    for rally, f0, ef in _rally_spans(rallies):
        if str(rally.get("end_reason", "")) == "estimated":
            continue
        lo, hi = seq.span(f0, ef)
        chains: list[list[int]] = []
        for k in range(lo, hi):
            if not seq.is_hit(k):
                continue
            prev = chains[-1][-1] if chains else None
            goes_on = (
                prev is not None
                and seq.frame[k] - seq.frame[prev] <= max_gap
                and PLAYER_TEAM.get(str(seq.player[k])) != PLAYER_TEAM.get(str(seq.player[prev]))
                and not (seq.in_rally[k] and not seq.in_rally[prev])  # a new point starts
            )
            if goes_on:
                chains[-1].append(k)
            else:
                chains.append([k])
        for chain in chains:
            cut = [k for k in chain if not seq.in_rally[k]]
            if len(cut) >= PLAY_ON_MIN_HITS:
                out.extend(cut)
    return out


def ball_in_play_s(rallies: pd.DataFrame | None, seq: EventSeq) -> float:
    """Seconds of ball in play: each rally from its serve to shortly after its last hit.

    A rally's segment can run until the next serve (rallies rebuilt from
    serves_all do), which would count the pauses between points as play.
    """
    if rallies is None or rallies.empty:
        return 0.0
    total_frames = 0.0
    covered_to = float("-inf")  # overlapping segments are counted once
    for rally, f0, ef in _rally_spans(rallies):
        sf = _safe_float(rally.get("start_frame"))
        lo, hi = seq.span(f0, ef)
        hit_frames = [seq.frame[k] for k in range(lo, hi) if seq.is_hit(k) and seq.in_rally[k]]
        if not hit_frames:
            continue
        start = min(sf, min(hit_frames))  # play starts at the serve hit
        end = min(ef, max(hit_frames) + BALL_IN_PLAY_AFTER_HIT_S * FPS)
        total_frames += max(0.0, end - max(start, covered_to))
        covered_to = max(covered_to, end)
    return total_frames / FPS


def _serve_side(fidx: FrameIndex, server: str, frame: float) -> str | None:
    """Half of the width (x) the server stands in at the serve: "R" for
    x >= 5, "L" below.  Only compared between two serves (same or other
    side), so it does not depend on which side is the server's right."""
    nearby = fidx.window(server, frame - 10, frame + 10)
    if nearby.empty:
        return None
    x = pd.to_numeric(nearby["x_m"], errors="coerce").iloc[0]
    if not np.isfinite(x):
        return None
    return "R" if x >= COURT_WIDTH / 2 else "L"


def split_first_serve_faults(
    outcomes: list[dict], seq: EventSeq, fidx: FrameIndex,
) -> tuple[list[dict], list[dict]]:
    """Separate the missed 1st serves from the points.

    The AI sometimes records a missed 1st serve as a rally of its own.  Such
    a rally is a 1st-serve fault, not a point, when all the clues agree:

    - its only hit is the server's serve;
    - the same player serves again next, from the same side (after a point
      the server changes side);
    - that 2nd serve comes within SECOND_SERVE_MAX_GAP_S.

    Returns (points, serve_faults); each fault carries ``second_serve_rally``.
    """
    points: list[dict] = []
    faults: list[dict] = []
    for i, o in enumerate(outcomes):
        nxt = outcomes[i + 1] if i + 1 < len(outcomes) else None
        if nxt is not None and o["hitters"] == [o["server"]] and nxt["server"] == o["server"]:
            gap = seq.frame[nxt["hit_positions"][0]] - seq.frame[o["hit_positions"][0]]
            side = _serve_side(fidx, o["server"], o["start_frame"])
            if (
                0 < gap <= SECOND_SERVE_MAX_GAP_S * FPS
                and side is not None
                and side == _serve_side(fidx, nxt["server"], nxt["start_frame"])
            ):
                faults.append({**o, "second_serve_rally": nxt["rally"]})
                continue
        points.append(o)
    return points, faults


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
        cur_side = _serve_side(fidx, srv, sf)
        if cur_side is None:
            prev_server, prev_side = srv, None
            continue
        if srv == prev_server and prev_side is not None and cur_side == prev_side:
            second.add(int(_safe_float(rally.get("rally"), -1)))
        prev_server, prev_side = srv, cur_side
    return second
