"""Enriched metrics: player ids differ between CSVs and must still match."""

from __future__ import annotations

import pandas as pd
import pytest

from spovio_metrics.enriched import compute_enriched, player_id


@pytest.mark.parametrize("raw", ["J1", "j1", 1, "1", "1.0", 1.0])
def test_player_id_normalization(raw):
    assert player_id(raw) == "J1"


def test_enriched_metrics_match_float_ids():
    hits_rich = pd.DataFrame({
        "player": [1.0, 1.0, 1.0, 2.0],
        "kind": ["hit"] * 4,
        "swing_hand": ["R", "R", "L", "R"],
        "speed_before": [10.0, 10.0, 10.0, 10.0],
        "speed_after": [12.0, 8.0, 15.0, 10.0],
        "ball_wrist": [0.2, 0.3, 0.9, 0.1],
        "team_repeat": ["False", "True", "False", "False"],
    })
    net_passes = pd.DataFrame({
        "n": [1, 2, 3, 4, 5],
        "time": ["00:01.00", "00:02.00", "00:03.00", "00:11.00", "00:12.00"],
        "sender": [1.0, 3.0, 1.0, 1.0, 4.0],
        "receiver": [3.0, 1.0, 4.0, 3.0, 2.0],
        "direction": ["near -> far"] * 5,
    })
    player_hand = pd.DataFrame({"player": [1, 2, 3, 4], "hand": ["R", "R", "L", "R"]})
    rallies = pd.DataFrame({
        "rally": [1, 2], "server": ["J1", "J3"], "start_s": [0.5, 10.0], "end_s": [5.0, 15.0],
        "side": ["right", "left"], "end_reason": ["next serve", "ball lost"],
    })

    e = compute_enriched(hits_rich, net_passes, player_hand, None, None, rallies, pd.DataFrame(), "J1")

    assert e["forehand_backhand"] == {"forehand_pct": 66.7, "backhand_pct": 33.3, "hand": "R"}
    assert e["power_ratio"]["accelerating_pct"] == 66.7
    assert e["contact_quality"]["total_analyzed"] == 3
    assert e["team_repeat"] == {"count": 1, "pct": 33.3}
    assert e["targeting"]["targets"] == {"J3": 2, "J4": 1}
    assert e["targeting"]["targeted_by"] == {"J3": 1, "J4": 0}
    # 3 passes in rally 1, 2 in rally 2 (n is a match-wide counter)
    assert e["rally_length"]["avg_exchanges"] == 2.5
    assert e["rally_length"]["max_exchanges"] == 3
