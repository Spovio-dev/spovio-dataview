"""Event table views and shot classification (how a shot ends)."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .common import (
    _num_col, _on_own_side, _partner, _team_half, _wall_on_own_side,
)
from .constants import (
    BALL_CAME_BACK_FRAMES, COURT_LENGTH, COURT_WIDTH, FPS, NET_MARGIN_M, NET_Y, PLAYER_TEAM,
    PREDICTED_METHODS, SERVE_HIT_LEAD_S, WALL_MARGIN_M,
)


class FrameIndex:
    """Per-player, frame-sorted access to players_frames (binary search windows)."""

    def __init__(self, pf: pd.DataFrame):
        self._data: dict[str, tuple[np.ndarray, pd.DataFrame]] = {}
        self._y: dict[str, np.ndarray] = {}
        for player, group in pf.groupby("player", sort=False):
            group = group.sort_values("frame", kind="stable").reset_index(drop=True)
            self._data[str(player)] = (group["frame"].to_numpy(dtype=float), group)
            self._y[str(player)] = _num_col(group, "y_m")

    def median_y(self, player: str, f0: float, f1: float) -> float:
        """Median y of *player* with f0 <= frame <= f1 (NaN when not tracked)."""
        entry = self._data.get(str(player))
        if entry is None:
            return float("nan")
        frames = entry[0]
        lo = int(np.searchsorted(frames, f0, side="left"))
        hi = int(np.searchsorted(frames, f1, side="right"))
        ys = self._y[str(player)][lo:hi]
        ys = ys[np.isfinite(ys)]
        return float(np.median(ys)) if len(ys) else float("nan")

    def window(self, player: str, f0: float, f1: float) -> pd.DataFrame:
        """Rows of *player* with f0 <= frame <= f1."""
        entry = self._data.get(str(player))
        if entry is None:
            return pd.DataFrame(columns=["frame", "x_m", "y_m", "speed_ms"])
        frames, group = entry
        lo = int(np.searchsorted(frames, f0, side="left"))
        hi = int(np.searchsorted(frames, f1, side="right"))
        return group.iloc[lo:hi]


class EventSeq:
    """Array view of the unified, frame-sorted event table (hits + ball events).

    Every metric that walks forward/backward from a hit uses this view, so they
    all see the same events, and numpy indexing is much faster than ``iloc``.
    """

    def __init__(self, hits: pd.DataFrame):
        self.n = len(hits)
        self.event = hits["event"].astype(str).to_numpy()
        if "player" in hits.columns:
            self.player = hits["player"].astype(str).to_numpy()
        else:
            self.player = np.full(self.n, "nan", dtype=object)
        self.frame = _num_col(hits, "frame")
        self.t_s = _num_col(hits, "t_s")
        self.x = _num_col(hits, "X")
        self.y = _num_col(hits, "Y")
        self.clearance = _num_col(hits, "clearance_over_net_m")
        self.speed_out = _num_col(hits, "speed_out_ms")
        # How the AI placed each ball event ("arc", "predicted-flight", ...)
        if "method" in hits.columns:
            self.method = hits["method"].fillna("").astype(str).to_numpy()
        else:
            self.method = np.full(self.n, "", dtype=object)
        if "in_rally" in hits.columns:
            self.in_rally = hits["in_rally"].fillna(True).astype(bool).to_numpy()
        else:
            self.in_rally = np.ones(self.n, dtype=bool)
        # Court half of the hitter at each hit ("low" / "high"), "" = unknown
        self.half = np.full(self.n, "", dtype=object)

    def set_hitter_halves(self, fidx: FrameIndex, window: int = 12) -> None:
        """Record which half each hitter stands in when hitting.

        Teams change ends during a match (after odd games), so a team's half
        cannot be fixed: it is read from the hitter's tracked position around
        the hit, then the partner's, then the ball's.
        """
        for k in range(self.n):
            if not self.is_hit(k) or not math.isfinite(self.frame[k]):
                continue
            player, f = str(self.player[k]), self.frame[k]
            y = fidx.median_y(player, f - window, f + window)
            if not math.isfinite(y):
                y = fidx.median_y(_partner(player), f - window, f + window)
            if not math.isfinite(y):
                y = self.y[k]
            if math.isfinite(y):
                self.half[k] = "low" if y < NET_Y else "high"

    def hitter_half(self, k: int, team: str) -> str:
        """Half of the hitter at position *k* (the team's starting half if unknown)."""
        return self.half[k] or _team_half(team)

    def span(self, f0: float, f1: float) -> tuple[int, int]:
        """Positions [lo, hi) of events with f0 <= frame <= f1."""
        lo = int(np.searchsorted(self.frame, f0, side="left"))
        hi = int(np.searchsorted(self.frame, f1, side="right"))
        return lo, hi

    def is_hit(self, k: int) -> bool:
        return self.event[k] == "player_hit" and self.player[k] in PLAYER_TEAM


@dataclass(frozen=True)
class ShotJudgement:
    """How a shot ends, and whether the AI detections behind that are trustworthy.

    *doubt* says why the call is uncertain ("" when sure):

    - ``missed_hit``       the ball came back over the net with no hit detected
    - ``bounce_at_net``    bounce right at the net, on the opponents' side
    - ``bounce_at_glass``  bounce right at the opponents' glass
    - ``bounce_at_line``   bounce just beyond a line (< 0.5 m): maybe the glass
    - ``glass_at_floor``   glass hit placed at floor level ("bounce-at-wall")
    - ``predicted_glass``  glass hit predicted, the cameras did not see the ball
    - ``no_position``      bounce without a position
    - ``no_landing``       the ball crossed the net, no landing recorded
    - ``no_event``         nothing recorded after the hit
    """

    kind: str
    sure: bool = True
    doubt: str = ""


def _doubtful(kind: str, doubt: str) -> ShotJudgement:
    return ShotJudgement(kind, False, doubt)


def judge_shot(
    seq: EventSeq,
    pos: int,
    team: str,
    end_frame: float | None = None,
    max_ahead: int = 15,
) -> ShotJudgement:
    """Judge where the shot hit at position *pos* by *team* ends up.

    Walks forward through ball events (net crossings are transit, not a landing).
    Kinds:

    - ``net``        ball into the net (or dropped back right at the net)
    - ``own_side``   ball bounced in the hitter's own half (never crossed)
    - ``wall``       ball hit the opponents' glass directly, before bouncing
    - ``out``        ball bounced outside the court
    - ``in``         valid bounce in the opponents' half
    - ``returned``   another player hit it before it landed (volley)
    - ``came_back``  the ball crossed and came back: the opponents returned it
                     but the AI missed that hit
    - ``crossed``    crossed the net, no landing recorded
    - ``unknown``    nothing usable recorded

    The first four are faults by the hitter (SHOT_ERRORS).  Hitting one's own
    glass is legal in padel, so it does not end the walk.

    The AI misses some bounces, glass hits and hits, so a call that rests on a
    doubtful detection is returned with ``sure=False``.  A bounce the AI saw
    is never turned into a fault because of its position alone.

    "Own" means the half the hitter stands in (teams change ends during a
    match); *team*'s starting half is only used when that is unknown.
    """
    half = seq.hitter_half(pos, team)
    crossed = False
    crossed_at = float("nan")
    landed: ShotJudgement | None = None  # valid bounce seen in the opponents' half
    landed_at = float("nan")
    back = False  # a later crossing says the ball came back over the net
    stop = min(seq.n, pos + max_ahead)
    for k in range(pos + 1, stop):
        if end_frame is not None and seq.frame[k] > end_frame:
            break
        ev = seq.event[k]
        x, y = seq.x[k], seq.y[k]
        has_xy = math.isfinite(x) and math.isfinite(y)

        if back:
            # Confirm with what follows: the ball is on the hitter's side again
            # (the opponents returned it, the AI missed that hit), or it is
            # still on theirs (the crossing was a jump of the 3D track).
            if ev == "floor_bounce" and has_xy:
                if _on_own_side(y, half):
                    return _doubtful("came_back", "missed_hit")
            elif ev == "player_hit":
                if PLAYER_TEAM.get(str(seq.player[k])) == team:
                    return _doubtful("came_back", "missed_hit")
            else:
                continue
            back = False  # phantom crossing
            if landed is not None:
                break  # second bounce or a hit on their side: the walk ends

        if landed is not None:
            if ev in ("player_hit", "floor_bounce", "ball_out", "net_hit"):
                break
            ref = crossed_at if crossed else landed_at
            if ev == "net_crossing" and seq.frame[k] - ref >= BALL_CAME_BACK_FRAMES:
                back = True
            continue

        if ev == "net_crossing":
            if crossed and seq.frame[k] - crossed_at >= BALL_CAME_BACK_FRAMES:
                back = True  # over the net and back again, no hit seen
                continue
            crossed, crossed_at = True, seq.frame[k]
            continue
        if ev == "player_hit":
            return ShotJudgement("returned")
        if ev == "net_hit":
            return ShotJudgement("net")
        if ev == "ball_out":
            return ShotJudgement("out")
        if ev.startswith("wall_"):
            own = _wall_on_own_side(ev, y, half)
            if own is True or (own is None and not crossed):
                continue
            if seq.method[k] == "bounce-at-wall":
                return _doubtful("wall", "glass_at_floor")
            if seq.method[k] in PREDICTED_METHODS:
                return _doubtful("wall", "predicted_glass")
            return ShotJudgement("wall")
        if ev != "floor_bounce":
            continue
        if not has_xy:
            return _doubtful("in" if crossed else "unknown", "no_position")
        if x < 0 or x > COURT_WIDTH or y < 0 or y > COURT_LENGTH:
            # Just beyond a line the ball may have met the glass: the AI's
            # position is not that precise.  Out, with a doubt.
            beyond = max(-x, x - COURT_WIDTH, -y, y - COURT_LENGTH)
            if beyond < WALL_MARGIN_M:
                return _doubtful("out", "bounce_at_line")
            return ShotJudgement("out")
        own = _on_own_side(y, half)
        at_net = abs(y - NET_Y) < NET_MARGIN_M
        if own and at_net:
            # Dropped back off the net (after a "crossing": maybe a net cord)
            return _doubtful("net", "bounce_at_net") if crossed else ShotJudgement("net")
        if own and crossed:
            return _doubtful("came_back", "missed_hit")
        at_glass = (
            x < WALL_MARGIN_M or x > COURT_WIDTH - WALL_MARGIN_M
            or y < WALL_MARGIN_M or y > COURT_LENGTH - WALL_MARGIN_M
        )
        if own:
            if at_glass:
                continue  # the ball met the hitter's own glass: legal
            return ShotJudgement("own_side")
        # Opponents' half.  Right at the net or a glass it may be a net ball or
        # a glass hit, but the AI saw a bounce: in, with a doubt.
        if at_net:
            landed = _doubtful("in", "bounce_at_net")
        elif at_glass:
            landed = _doubtful("in", "bounce_at_glass")
        else:
            landed = ShotJudgement("in")
        landed_at = seq.frame[k]
    if back:
        return _doubtful("came_back", "missed_hit")
    if landed is not None:
        return landed
    if crossed:
        return _doubtful("crossed", "no_landing")
    return _doubtful("unknown", "no_event")


def classify_shot(
    seq: EventSeq,
    pos: int,
    team: str,
    end_frame: float | None = None,
    max_ahead: int = 15,
) -> str:
    """Kind of ending of the shot at *pos* (see judge_shot)."""
    return judge_shot(seq, pos, team, end_frame, max_ahead).kind


def _clearance_after(seq: EventSeq, pos: int, max_ahead: int = 5) -> float:
    """Height over the net of the shot hit at *pos* (NaN when not recorded)."""
    for k in range(pos + 1, min(seq.n, pos + max_ahead)):
        if seq.event[k] == "net_crossing":
            c = seq.clearance[k]
            return float(c) if math.isfinite(c) and c > 0 else math.nan
        if seq.event[k] == "player_hit":
            break
    return math.nan


def _mark_in_rally(hits: pd.DataFrame, serves_all: pd.DataFrame | None) -> pd.DataFrame:
    """Mark each row with in_rally=True/False based on serve-to-serve windows.

    Within each window (serve frame → next serve frame), we walk forward through
    events.  Once a *terminal* event fires the point is over and every subsequent
    player_hit before the next serve is out-of-rally.

    Terminal events (point-ending):
      - net_hit              ball hit the net (fault)
      - double floor_bounce  two floor_bounce without a player_hit between = double bounce
      - ball_out             ball left the court

    Note: wall_* events are NOT terminal — in padel, the ball bouncing off
    walls/glass is normal play.
    """
    hits = hits.copy()
    hits["in_rally"] = True

    if serves_all is None or serves_all.empty:
        return hits

    # Every detected serve opens a point (the AI's warm-up label is not used)
    match_serves = serves_all

    serve_frames = sorted(
        match_serves["frame_hit"].dropna().astype(float).astype(int).unique()
    )
    if not serve_frames:
        return hits

    max_frame = int(hits["frame"].max()) if "frame" in hits.columns else 999999
    # The serve hit is recorded a few frames before the serve frame
    lead = int(round(SERVE_HIT_LEAD_S * FPS))
    windows = []
    for i, sf in enumerate(serve_frames):
        ef = serve_frames[i + 1] - lead - 1 if i + 1 < len(serve_frames) else max_frame
        windows.append((sf - lead, ef))

    for start_f, end_f in windows:
        window = hits[(hits["frame"] >= start_f) & (hits["frame"] <= end_f)]
        if window.empty:
            continue

        point_over = False
        bounce_count = 0
        for idx in window.index:
            ev = str(window.at[idx, "event"])

            if point_over:
                if ev == "player_hit":
                    hits.at[idx, "in_rally"] = False
                continue

            if ev == "net_hit":
                point_over = True
            elif ev == "ball_out":
                point_over = True
            elif ev == "floor_bounce":
                bounce_count += 1
                if bounce_count >= 2:
                    point_over = True
            elif ev == "player_hit":
                bounce_count = 0

    return hits
