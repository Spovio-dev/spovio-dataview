"""End-to-end checks on compute_all: consistency between tabs and sane values."""

from __future__ import annotations

import json

import numpy as np
import pandas as pd
import pytest

from spovio_metrics import compute_all
from spovio_metrics.common import _distance_m
from spovio_metrics.intensity import _acceleration_timeline


@pytest.fixture
def result(match_csvs):
    return compute_all(match_csvs)


def test_contribution_agrees_with_match_stats(result):
    a = result["analytics"]
    stats = a["match_stats"]
    assert stats["A"]["points_won"] == 1
    assert stats["B"]["points_won"] == 3
    for player, team in (("J1", "A"), ("J2", "A"), ("J3", "B"), ("J4", "B")):
        contrib = a["contribution"][player]
        assert contrib["points_played"] == stats[team]["points_total"]
        assert contrib["points_won"] == stats[team]["points_won"]


def test_contribution_breakdown_of_j1(result):
    c = result["analytics"]["contribution"]["J1"]
    # Won: rally 2 (own ace). Lost: J2 net error, own glass error, J4 winner.
    assert c["positive_pct"] == 25.0
    assert c["negative_pct"] == 25.0
    assert c["how_you_win"] == {
        "winners_pct": 100.0, "partner_winners_pct": 0.0, "opponent_errors_pct": 0.0,
        "uncertain_pct": 0.0,
    }
    assert c["how_you_lose"] == {
        "net_errors_pct": 0.0,
        "wall_errors_pct": 33.3,
        "partner_errors_pct": 33.3,
        "opponent_winners_pct": 33.3,
        "uncertain_pct": 0.0,
    }
    assert c["uncertain_points"] == 0


@pytest.mark.parametrize("player", ["J1", "J2", "J3", "J4"])
def test_breakdowns_sum_to_100(result, player):
    c = result["analytics"]["contribution"][player]
    for part in ("how_you_win", "how_you_lose"):
        total = sum(c[part].values())
        assert total == pytest.approx(100, abs=0.5) or total == 0


def test_aces_and_serve_winners(result):
    a = result["analytics"]
    assert a["match_stats"]["A"]["aces"] == 1
    serve = a["serve_returns"]["J1"]["serve"]
    assert serve["total"] == 2
    assert serve["winners_pct"] == 50.0


def test_returns_use_the_net_crossing_clearance(result):
    # J3 returned rally 1 with a 2.5 m clearance (lob); J2 returned rally 4 at 3.0 m
    returns_j3 = result["analytics"]["serve_returns"]["J3"]["returns"]
    assert returns_j3["total"] == 1
    assert returns_j3["types"]["flat_pct"] == 0.0
    returns_j2 = result["analytics"]["serve_returns"]["J2"]["returns"]
    assert returns_j2["total"] == 1
    assert returns_j2["types"]["flat_pct"] == 0.0
    # The partner's first ball is not a return
    assert result["analytics"]["serve_returns"]["J1"]["returns"]["total"] == 1  # rally 3 only
    assert result["analytics"]["serve_returns"]["J4"]["returns"]["total"] == 0


def test_bounce_to_hit_is_not_called_reaction_time(result):
    shots = result["analytics"]["shots"]["J1"]
    assert "reaction_avg_s" not in shots
    assert "bounce_to_hit_avg_s" in shots
    assert "reaction_time" in result["analytics"]["intensity"]["J1"]


def test_summary_does_not_judge_a_player_who_never_served(result):
    summary = result["analytics"]["summary"]
    # J2 never serves in the synthetic match; J1 serves rallies 1 and 2
    serve_stat = summary["J2"]["best_stats"][0]
    assert serve_stat["value"] == "—"
    assert serve_stat["qualifier"] == "Non mesurée"
    assert summary["J1"]["best_stats"][0]["value"].endswith("%")


def test_result_is_json_serializable(result):
    from app import _sanitize

    json.dumps(_sanitize(result), allow_nan=False)


def test_tracking_gaps_do_not_create_acceleration_spikes():
    frames = np.arange(200)
    speeds = np.full(200, 2.0)
    speeds[100:110] = np.nan  # player lost by the tracker for 10 frames
    pdf = pd.DataFrame({"frame": frames, "t": frames / 25, "speed_ms": speeds})
    _timeline, peak_acc, peak_dec = _acceleration_timeline(pdf)
    assert abs(peak_acc["value"]) < 1.0
    assert abs(peak_dec["value"]) < 1.0


def test_distance_ignores_long_tracking_gaps():
    pdf = pd.DataFrame({"frame": [0, 1, 2, 500], "speed_ms": [1.0, 1.0, 1.0, 1.0]})
    # 3 frames at 1 m/s + one row after a long gap capped at MAX_GAP_FRAMES (5)
    assert _distance_m(pdf) == pytest.approx((1 + 1 + 1 + 5) / 25)
