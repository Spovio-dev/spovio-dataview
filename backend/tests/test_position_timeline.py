"""Position timeline: distance to the net every 30 s, whatever the end played."""

from __future__ import annotations

import pandas as pd

from spovio_metrics.position import _position_timeline


def _frames(*spans):
    """Rows every second: (t_start, t_end, y)."""
    return pd.DataFrame(
        [{"t": float(t), "y_m": y} for t0, t1, y in spans for t in range(t0, t1)]
    )


def test_zone_is_read_from_the_distance_to_the_net():
    tl = _position_timeline(_frames((0, 30, 5.0), (30, 60, 19.0), (60, 90, 10.0)))
    assert tl == [
        {"time": "0'", "zone": 1.5, "dist_net_m": 5.0},     # mid-court, low half
        {"time": "0'30", "zone": 0.3, "dist_net_m": 9.0},   # back of the high half
        {"time": "1'", "zone": 3.0, "dist_net_m": 0.0},     # at the net
    ]


def test_a_slice_across_a_change_of_ends_keeps_its_distance():
    # 15 s at 7 m from the net on one side, 15 s at 7 m on the other side
    [point] = _position_timeline(_frames((0, 15, 3.0), (15, 30, 17.0)))
    assert point == {"time": "0'", "zone": 0.9, "dist_net_m": 7.0}


def test_untracked_slices_are_gaps():
    tl = _position_timeline(_frames((0, 10, 8.0), (70, 80, 12.0)))
    assert [p["time"] for p in tl] == ["0'", "0'30", "1'"]
    assert tl[1] == {"time": "0'30", "zone": None, "dist_net_m": None}
    assert tl[2]["dist_net_m"] == 2.0


def test_no_tracking_gives_no_timeline():
    assert _position_timeline(pd.DataFrame(columns=["t", "y_m"])) == []
