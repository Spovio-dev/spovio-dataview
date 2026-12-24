"""Values shown on different tabs must never contradict each other."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from spovio_metrics import compute_all
from spovio_metrics.constants import FPS, TEAM_PLAYERS
from spovio_metrics.events import EventSeq
from spovio_metrics.rallies import ball_in_play_s, compute_rally_outcomes

PLAYERS = ["J1", "J2", "J3", "J4"]


@pytest.fixture
def analytics(match_csvs):
    return compute_all(match_csvs)["analytics"]


@pytest.mark.parametrize("player", PLAYERS)
def test_faults_are_the_points_lost_on_own_errors(analytics, player):
    """Valides vs Fautes (Heatmap) == Contribution négative (Contribution)."""
    sh = analytics["shots"][player]
    co = analytics["contribution"][player]
    own_errors = round(co["negative_pct"] * co["points_played"] / 100)
    # + the missed 1st serves, which are faults but not points
    assert sh["fault_count"] == own_errors + sh["first_serve_faults"]
    assert sum(t["is_fault"] for t in sh["trajectories"]) == sh["fault_count"]


@pytest.mark.parametrize("player", PLAYERS)
def test_shot_status_shares_and_counts_agree(analytics, player):
    pos = analytics["position"][player]
    sh = analytics["shots"][player]
    assert pos["total_shots"] == sh["total"] == sum(sh["status_counts"].values())
    if sh["total"]:
        assert sum(pos["shot_status"].values()) == 100
        assert pos["valid_pct"] + pos["fault_pct"] + pos["uncertain_pct"] == 100
        assert pos["valid_pct"] == pos["shot_status"]["rebond_sol"] + pos["shot_status"]["retour_direct"]
    # Court dots / trajectories use the same per-shot calls as the counts
    by_type: dict[str, int] = {}
    for t in sh["trajectories"]:
        by_type[t["type"]] = by_type.get(t["type"], 0) + 1
    assert by_type == {k: v for k, v in sh["status_counts"].items() if v}


@pytest.mark.parametrize("player", PLAYERS)
def test_shares_sum_to_100(analytics, player):
    sh = analytics["shots"][player]
    hz = sh["hit_zone"]
    assert sum(hz["counts"].values()) == sh["total"]
    if sh["total"]:
        assert hz["net_pct"] + hz["mid_pct"] + hz["back_pct"] == 100
        assert sum(sh["hit_aiming"].values()) == 100
    assert sum(analytics["position"][player]["zones"].values()) == pytest.approx(100, abs=0.11)


def test_serves_add_up_to_team_serve_points(analytics):
    for team, players in TEAM_PLAYERS.items():
        served = sum(analytics["serve_returns"][p]["serve"]["total"] for p in players)
        assert served == analytics["match_stats"][team]["serve_total"]


@pytest.mark.parametrize("player", PLAYERS)
def test_speeds_and_times_agree(analytics, player):
    pos = analytics["position"][player]
    it = analytics["intensity"][player]
    assert it["sprints"]["max_speed_kmh"] <= pos["speed_max_kmh"]
    assert it["effective_time_min"] <= it["total_time_min"]


def test_overlapping_rallies_count_a_point_once(match_csvs):
    """A hit inside two overlapping segments belongs to one point only."""
    hits = match_csvs["hits_events"]
    seq = EventSeq(hits)
    rallies = match_csvs["rallies_selected"]
    first = rallies.iloc[[0]].copy()
    dup = first.copy()
    dup["rally"] = 99
    dup["start_frame"] = dup["start_frame"] + 1  # overlaps the first rally
    both = pd.concat([first, dup], ignore_index=True)
    outcomes = compute_rally_outcomes(both, seq)
    assert len(outcomes) == 1
    # counted once (within one frame: the later copy starts one frame after)
    assert ball_in_play_s(both, seq) == pytest.approx(ball_in_play_s(first, seq), abs=1.5 / FPS)


@pytest.mark.parametrize("player", PLAYERS)
def test_serve_sides_and_rally_endings_count_match_points(analytics, player):
    e = analytics["enriched"][player]
    serves = analytics["serve_returns"][player]["serve"]["total"]
    sides = e["side_performance"]
    assert e["warmup_filter"]["match_serves"] == serves
    assert sides["deuce_rallies"] + sides["advantage_rallies"] <= serves
    if e["rally_endings"]:
        assert sum(e["rally_endings"].values()) == analytics["point_confidence"]["points"]


def test_warm_up_label_is_ignored(match_csvs):
    """Every serve detected by the AI is a match point, even labelled warm-up."""
    from spovio_metrics.rallies import select_match_rallies

    rallies = match_csvs["rallies_selected"]
    serves = pd.DataFrame({
        "frame_hit": rallies["start_frame"], "rally": rallies["rally"],
        "phase": ["warm-up"] * len(rallies), "team": "", "side": "",
    })
    assert len(select_match_rallies(rallies, serves)) == len(rallies)
    with_labels = compute_all({**match_csvs, "serves_selected": serves})["analytics"]
    without = compute_all(match_csvs)["analytics"]
    assert with_labels["match_stats"] == without["match_stats"]


def test_serve_hit_recorded_before_rally_start_belongs_to_the_point(match_csvs):
    """The serve hit is often logged a few frames before the rally start."""
    rallies = match_csvs["rallies_selected"].copy()
    seq = EventSeq(match_csvs["hits_events"])
    before = compute_rally_outcomes(rallies, seq)
    late = rallies.copy()
    late["start_frame"] = late["start_frame"] + 5  # serve hit now 5 frames "early"
    after = compute_rally_outcomes(late, seq)
    assert [o["hit_positions"] for o in after] == [o["hit_positions"] for o in before]


def test_tracking_burst_gives_no_impossible_acceleration():
    """A few-frame position jump must not produce a -12 m/s² 'peak'."""
    from spovio_metrics.intensity import _acceleration_timeline

    n = 500
    speed = np.full(n, 1.0)
    speed[250:254] = [4.0, 7.8, 5.0, 0.5]  # tracking burst
    y = np.full(n, 15.0)
    y[250:254] = [18.3, 20.7, 20.9, 19.0]  # seen behind the back wall
    pdf = pd.DataFrame({
        "frame": np.arange(n), "t": np.arange(n) / FPS,
        "speed_ms": speed, "x_m": 5.0, "y_m": y,
    })
    _, peak_acc, peak_dec = _acceleration_timeline(pdf)
    assert peak_acc["value"] < 3
    assert peak_dec["value"] > -3


@pytest.mark.parametrize("player", PLAYERS)
def test_net_faults_are_drawn_on_the_net(analytics, player):
    sh = analytics["shots"][player]
    for t in sh["target_map"]:
        if t["type"] == "balle_au_filet":
            assert t["y"] == 10.0
    for t in sh["trajectories"]:
        if t["type"] == "balle_au_filet":
            assert t["endY"] == 10.0


class _FakeFrames:
    """FrameIndex stand-in: the server stands at x_of[frame]."""

    def __init__(self, x_of):
        self.x_of = x_of

    def window(self, player, f0, f1):
        xs = [x for f, x in self.x_of.items() if f0 <= f <= f1]
        return pd.DataFrame({"x_m": xs})


def _outcome(rally, server, frame, hitters, pos):
    return {"rally": rally, "server": server, "start_frame": frame, "hitters": hitters,
            "hit_positions": pos, "end_kind": "winner", "sure": False}


def test_missed_first_serve_is_a_fault_not_a_point():
    from types import SimpleNamespace

    from spovio_metrics.rallies import split_first_serve_faults

    seq = SimpleNamespace(frame=np.array([1000, 1120, 1200, 1300, 2000]))
    fidx = _FakeFrames({1000: 7.0, 1120: 7.0, 2000: 3.0})
    outcomes = [
        _outcome(1, "J1", 1000, ["J1"], [0]),               # serve only
        _outcome(2, "J1", 1120, ["J1", "J3", "J1"], [1, 2, 3]),  # same side, 4.8 s later
        _outcome(3, "J1", 2000, ["J1"], [4]),               # other side: a real point
    ]
    points, faults = split_first_serve_faults(outcomes, seq, fidx)
    assert [o["rally"] for o in faults] == [1]
    assert faults[0]["second_serve_rally"] == 2
    assert [o["rally"] for o in points] == [2, 3]


@pytest.mark.parametrize("player", PLAYERS)
def test_acceleration_peaks_are_points_of_the_chart(analytics, player):
    it = analytics["intensity"][player]
    timeline = {p["time"]: p for p in it["acceleration_timeline"]}
    acc, dec = it["peak_accel"], it["peak_decel"]
    if acc.get("tick"):
        assert timeline[acc["tick"]]["acc"] == acc["value"]
        assert acc["value"] == max(p["acc"] for p in timeline.values())
    if dec.get("tick"):
        assert timeline[dec["tick"]]["dec"] == dec["value"]
        assert dec["value"] == min(p["dec"] for p in timeline.values())


def test_net_cord_shot_lands_after_the_net():
    """A ball that touches the net and goes over lands on the floor beyond."""
    from spovio_metrics.shots import _target_map, _trajectories

    hits = pd.DataFrame({
        "frame": [100, 118, 150, 170],
        "t_s": [4.0, 4.72, 6.0, 6.8],
        "event": ["player_hit", "net_hit", "floor_bounce", "player_hit"],
        "player": ["J1", None, None, "J3"],
        "X": [5.0, 6.98, 7.58, 7.0], "Y": [3.0, 10.0, 16.1, 17.0],
        "speed_out_ms": [12.0, np.nan, np.nan, 10.0],
        "in_rally": [True, True, True, True],
    })
    calls = {0: "rebond_sol"}
    assert _trajectories(hits, "J1", calls)[0]["endY"] == 16.1
    assert _target_map(hits, "J1", calls)[0]["y"] == 16.1
    # a real net fault still ends on the net
    assert _target_map(hits, "J1", {0: "balle_au_filet"})[0]["y"] == 10.0
