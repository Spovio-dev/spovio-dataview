"""The AI misses some bounces, glass hits and hits: doubtful calls are flagged,
counted in the score, and credited to no player."""

from __future__ import annotations

import pandas as pd
import pytest

from spovio_metrics import compute_all
from spovio_metrics.events import EventSeq, judge_shot
from spovio_metrics.points import (
    compute_contribution, compute_match_stats, compute_point_confidence,
)
from spovio_metrics.rallies import compute_rally_outcomes

from conftest import _ev


def _seq(*rows) -> EventSeq:
    return EventSeq(pd.DataFrame(list(rows)))


def _method(row: dict, method: str) -> dict:
    return {**row, "method": method}


HIT_A = _ev(0, "player_hit", "J1", 5.0, 4.0)  # team A hits from its own half (y < 10)
CROSS = _ev(5, "net_crossing", x=5.0, y=10.0)


@pytest.mark.parametrize(
    "after, kind, sure, doubt",
    [
        # seen clearly: sure calls
        ([CROSS, _ev(9, "floor_bounce", x=5.0, y=15.0)], "in", True, ""),
        ([_ev(5, "net_hit", x=5.0, y=10.0)], "net", True, ""),
        ([CROSS, _ev(9, "wall_Y20", x=5.0, y=20.0)], "wall", True, ""),
        # the ball fell back right at the net, in the hitter's half: a net ball
        ([_ev(5, "floor_bounce", x=5.0, y=9.7)], "net", True, ""),
        # a bounce the AI saw is not turned into a fault by its position alone
        ([CROSS, _ev(9, "floor_bounce", x=5.0, y=10.3)], "in", False, "bounce_at_net"),
        ([CROSS, _ev(9, "floor_bounce", x=9.8, y=15.0)], "in", False, "bounce_at_glass"),
        ([CROSS, _ev(9, "floor_bounce", x=5.0, y=19.8)], "in", False, "bounce_at_glass"),
        # just beyond a line the ball may have met the glass: out, with a doubt
        ([CROSS, _ev(9, "floor_bounce", x=-0.05, y=15.0)], "out", False, "bounce_at_line"),
        ([CROSS, _ev(9, "floor_bounce", x=5.0, y=20.3)], "out", False, "bounce_at_line"),
        # counter-test: well beyond the line, out for sure
        ([CROSS, _ev(9, "floor_bounce", x=-1.0, y=15.0)], "out", True, ""),
        # bounce at the hitter's own glass: legal, the walk goes on
        (
            [_ev(3, "floor_bounce", x=0.2, y=3.0), CROSS, _ev(9, "floor_bounce", x=5.0, y=15.0)],
            "in", True, "",
        ),
        # glass hits the cameras did not really see
        (
            [CROSS, _method(_ev(9, "wall_Y20", x=5.0, y=20.0), "predicted-flight")],
            "wall", False, "predicted_glass",
        ),
        (
            [CROSS, _method(_ev(9, "wall_X10", x=10.0, y=15.0), "bounce-at-wall")],
            "wall", False, "glass_at_floor",
        ),
        # over the net and back again: the opponents' hit was missed
        ([CROSS, _ev(30, "net_crossing", x=5.0, y=10.0)], "came_back", False, "missed_hit"),
        ([CROSS, _ev(30, "floor_bounce", x=5.0, y=6.0)], "came_back", False, "missed_hit"),
        (
            [CROSS, _ev(9, "floor_bounce", x=5.0, y=15.0), _ev(30, "net_crossing", x=5.0, y=10.0),
             _ev(40, "floor_bounce", x=5.0, y=6.0)],
            "came_back", False, "missed_hit",
        ),
        # a "crossing" followed by a bounce still on the opponents' side is a
        # jump of the 3D track: the ball bounced twice there, the shot was good
        (
            [CROSS, _ev(9, "floor_bounce", x=5.0, y=15.0), _ev(30, "net_crossing", x=5.0, y=10.0),
             _ev(35, "floor_bounce", x=5.0, y=16.0)],
            "in", True, "",
        ),
        (
            [CROSS, _ev(30, "net_crossing", x=5.0, y=10.0), _ev(35, "floor_bounce", x=5.0, y=16.0)],
            "in", True, "",
        ),
        # ball "crossed" then fell right at the net in the hitter's half
        ([CROSS, _ev(30, "floor_bounce", x=5.0, y=9.8)], "net", False, "bounce_at_net"),
        # the same crossing detected twice is not a missed hit
        (
            [CROSS, _ev(9, "net_crossing", x=5.0, y=10.0), _ev(12, "floor_bounce", x=5.0, y=15.0)],
            "in", True, "",
        ),
        ([CROSS], "crossed", False, "no_landing"),
        ([], "unknown", False, "no_event"),
    ],
)
def test_judge_shot(after, kind, sure, doubt):
    j = judge_shot(_seq(HIT_A, *after), 0, "A")
    assert (j.kind, j.sure, j.doubt) == (kind, sure, doubt)


def test_missed_return_gives_the_point_to_the_opponents_unsure():
    seq = _seq(
        _ev(100, "player_hit", "J1", 3.0, 2.0),
        _ev(110, "net_crossing", x=4.0, y=10.0),
        _ev(120, "floor_bounce", x=5.0, y=14.0),
        # J3 returned here, but the AI missed the hit
        _ev(140, "net_crossing", x=5.0, y=10.0),
        _ev(150, "floor_bounce", x=6.0, y=5.0),
    )
    rallies = pd.DataFrame([{"rally": 1, "server": "J1", "start_frame": 90, "end_frame": 160}])
    [o] = compute_rally_outcomes(rallies, seq)
    assert (o["last_hitter"], o["end_kind"], o["winning_team"]) == ("J1", "missed_hit", "B")
    assert (o["sure"], o["doubt"]) == (False, "missed_hit")
    # not an ace nor a double fault for the server
    stats = compute_match_stats([o], second_serves={1})
    assert stats["B"]["points_won"] == 1
    assert stats["A"]["aces"] == stats["A"]["double_faults"] == 0


def _outcome(winning_team, end_kind, last_hitter, sure=True, doubt=""):
    return {
        "rally": 0, "server": "J1", "serving_team": "A", "hitters": ["J1", "J3", last_hitter],
        "last_hitter": last_hitter, "end_kind": end_kind, "winning_team": winning_team,
        "team_last_hitter": {"A": "J1", "B": "J3"}, "sure": sure, "doubt": doubt,
    }


def test_uncertain_points_count_in_the_score_but_are_credited_to_nobody():
    outcomes = [
        _outcome("A", "winner", "J1"),                                   # sure J1 winner
        _outcome("A", "winner", "J1", sure=False, doubt="bounce_at_glass"),
        _outcome("B", "missed_hit", "J1", sure=False, doubt="missed_hit"),
        _outcome("B", "net", "J1"),                                      # sure J1 error
    ]
    c = compute_contribution(outcomes, "J1")
    assert (c["points_played"], c["points_won"], c["points_lost"]) == (4, 2, 2)
    assert c["uncertain_points"] == 2
    assert c["how_you_win"] == {
        "winners_pct": 50.0, "partner_winners_pct": 0.0, "opponent_errors_pct": 0.0,
        "uncertain_pct": 50.0,
    }
    assert c["how_you_lose"]["net_errors_pct"] == 50.0
    assert c["how_you_lose"]["uncertain_pct"] == 50.0
    assert c["positive_pct"] == 25.0 and c["negative_pct"] == 25.0
    assert compute_match_stats(outcomes, set())["A"]["points_won"] == 2


def test_point_confidence_lists_the_reasons():
    outcomes = [
        _outcome("A", "winner", "J1"),
        _outcome("A", "winner", "J1", sure=False, doubt="bounce_at_glass"),
        _outcome("B", "missed_hit", "J1", sure=False, doubt="missed_hit"),
        _outcome("A", "winner", "J1", sure=False, doubt="bounce_at_glass"),
    ]
    assert compute_point_confidence(outcomes) == {
        "points": 4, "uncertain": 3, "uncertain_pct": 75.0,
        "reasons": {"bounce_at_glass": 2, "missed_hit": 1},
    }


def test_synthetic_match_points_are_all_sure(match_csvs):
    assert compute_all(match_csvs)["analytics"]["point_confidence"] == {
        "points": 4, "uncertain": 0, "uncertain_pct": 0.0, "reasons": {},
    }
