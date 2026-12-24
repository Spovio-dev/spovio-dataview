"""Shot classification and rally outcomes: the rules every point-based metric uses."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from spovio_metrics.events import EventSeq, classify_shot
from spovio_metrics.rallies import compute_rally_outcomes

from conftest import _ev, make_hits, make_rallies


def _seq(*rows) -> EventSeq:
    return EventSeq(pd.DataFrame(list(rows)))


HIT_A = _ev(0, "player_hit", "J1", 5.0, 4.0)  # team A hits from its own half (y < 10)


@pytest.mark.parametrize(
    "after, expected",
    [
        ([_ev(5, "net_hit", x=5.0, y=10.0)], "net"),
        # bounce right at the net, still in the hitter's half: the ball fell back
        ([_ev(5, "floor_bounce", x=5.0, y=9.7)], "net"),
        ([_ev(5, "net_crossing"), _ev(9, "floor_bounce", x=5.0, y=15.0)], "in"),
        # crossing not detected, but the bounce is in the opponents' half: still in
        ([_ev(9, "floor_bounce", x=5.0, y=15.0)], "in"),
        ([_ev(9, "floor_bounce", x=5.0, y=6.0)], "own_side"),
        ([_ev(5, "net_crossing"), _ev(9, "ball_out")], "out"),
        ([_ev(5, "net_crossing"), _ev(9, "wall_X10", x=10.0, y=15.0)], "wall"),
        # straight into the opponents' back glass = fault
        ([_ev(5, "net_crossing"), _ev(9, "wall_Y20", x=5.0, y=20.0)], "wall"),
        # own back glass is legal: the ball then crosses and lands in
        (
            [_ev(3, "wall_Y0", x=5.0, y=0.0), _ev(6, "net_crossing"),
             _ev(9, "floor_bounce", x=5.0, y=15.0)],
            "in",
        ),
        ([_ev(5, "net_crossing"), _ev(9, "player_hit", "J3", 5.0, 14.0)], "returned"),
        ([_ev(5, "net_crossing")], "crossed"),
        ([], "unknown"),
    ],
)
def test_classify_shot(after, expected):
    seq = _seq(HIT_A, *after)
    assert classify_shot(seq, 0, "A") == expected


def test_classify_shot_is_mirrored_for_team_b():
    seq = _seq(_ev(0, "player_hit", "J3", 5.0, 16.0), _ev(5, "net_crossing"),
               _ev(9, "wall_Y0", x=5.0, y=0.0))
    assert classify_shot(seq, 0, "B") == "wall"
    seq = _seq(_ev(0, "player_hit", "J3", 5.0, 16.0), _ev(9, "floor_bounce", x=5.0, y=14.0))
    assert classify_shot(seq, 0, "B") == "own_side"


def test_classify_shot_respects_end_frame():
    seq = _seq(HIT_A, _ev(50, "net_hit", x=5.0, y=10.0))
    assert classify_shot(seq, 0, "A", end_frame=20) == "unknown"


def test_missing_coordinates_do_not_fake_a_wall():
    # NaN coordinates used to become (0, 0) and be reclassified as wall_X0
    seq = _seq(HIT_A, _ev(5, "net_crossing"), _ev(9, "floor_bounce", x=np.nan, y=np.nan))
    assert classify_shot(seq, 0, "A") == "in"


def test_rally_outcomes_of_the_synthetic_match():
    seq = EventSeq(make_hits())
    outcomes = compute_rally_outcomes(make_rallies(), seq)
    summary = [(o["rally"], o["last_hitter"], o["end_kind"], o["winning_team"]) for o in outcomes]
    assert summary == [
        (1, "J2", "net", "B"),
        (2, "J1", "winner", "A"),
        (3, "J1", "wall", "B"),
        (4, "J4", "winner", "B"),
    ]
    assert outcomes[1]["hitters"] == ["J1"]
    assert outcomes[0]["team_last_hitter"] == {"A": "J2", "B": "J3"}
