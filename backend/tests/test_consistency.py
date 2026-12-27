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
    seq = EventSeq(hits)
    assert _trajectories(hits, "J1", calls)[0]["endY"] == 16.1
    assert _target_map(hits, "J1", calls, seq)[0]["y"] == 16.1
    # a real net fault still ends on the net
    assert _target_map(hits, "J1", {0: "balle_au_filet"}, seq)[0]["y"] == 10.0


def test_landing_dots_carry_the_time_of_their_shot():
    """The Heatmap replay shows each landing dot at the time of its hit, the
    same time as the shot's trajectory (not the time of the impact)."""
    from spovio_metrics.shots import _target_map, _trajectories

    hits = pd.DataFrame({
        "frame": [100, 130, 150, 190],
        "t_s": [4.0, 5.2, 6.0, 7.6],
        "event": ["player_hit", "floor_bounce", "player_hit", "floor_bounce"],
        "player": ["J1", None, "J3", None],
        "X": [5.0, 6.0, 6.0, 4.0], "Y": [3.0, 16.0, 17.0, 4.0],
        "speed_out_ms": [12.0, np.nan, 10.0, np.nan],
        "in_rally": [True, True, True, True],
    })
    calls = {0: "rebond_sol", 2: "rebond_sol"}
    seq = EventSeq(hits)
    j1 = _target_map(hits, "J1", calls, seq)
    assert [t["t_s"] for t in j1] == [4.0]
    assert j1[0]["t_s"] == _trajectories(hits, "J1", calls)[0]["t_s"]
    # counter-test: the other player's dot has its own hit time
    assert [t["t_s"] for t in _target_map(hits, "J3", calls, seq)] == [6.0]



def _volley_rally(volley_x, volley_y):
    """J1 hits, J3 volleys (ball position given by *volley_x/y*), J1 hits again."""
    return pd.DataFrame({
        "frame": [100, 130, 160],
        "t_s": [4.0, 5.2, 6.4],
        "event": ["player_hit", "player_hit", "player_hit"],
        "player": ["J1", "J3", "J1"],
        "X": [5.0, volley_x, 4.0], "Y": [3.0, volley_y, 4.0],
        "player_X": [5.2, 6.64, 4.1], "player_Y": [2.8, 13.40, 3.9],
        "speed_out_ms": [12.0, 10.0, 11.0],
        "in_rally": [True, True, True],
    })


def test_shot_to_a_volley_without_ball_position_ends_at_the_volleyer():
    """A volley the ball track lost has no X/Y: the shot ends at the volleyer,
    never in the (0, 0) corner, and the volley itself starts there."""
    from spovio_metrics.shots import _target_map, _trajectories

    hits = _volley_rally(np.nan, np.nan)
    calls = {0: "retour_direct", 1: "retour_direct"}
    to_volley = _trajectories(hits, "J1", calls)[0]
    assert (to_volley["endX"], to_volley["endY"]) == (6.64, 13.40)
    assert _target_map(hits, "J1", calls, EventSeq(hits))[0]["y"] == 13.40
    volley = _trajectories(hits, "J3", calls)[0]
    assert (volley["startX"], volley["startY"]) == (6.64, 13.40)
    # counter-test: a known ball position is used, not the player's
    hits = _volley_rally(6.0, 12.5)
    to_volley = _trajectories(hits, "J1", calls)[0]
    assert (to_volley["endX"], to_volley["endY"]) == (6.0, 12.5)


# --- Values that do not depend on which end of the court a player is at ---

def _still_players(n, ends):
    """4 players standing still; *ends* gives, per frame, whether ends changed."""
    rows = []
    pos = {"J1": (7.5, 3.0), "J2": (2.5, 3.0), "J3": (2.5, 17.0), "J4": (7.5, 17.0)}
    for f in range(n):
        for p, (x, y) in pos.items():
            if ends(f):
                x, y = 10 - x, 20 - y
            rows.append({"frame": f, "t": f / FPS, "player": p, "x_m": x, "y_m": y,
                         "speed_ms": 0.0, "in_play": True})
    return pd.DataFrame(rows)


def test_changing_ends_is_not_covering_the_court():
    from spovio_metrics.position import _compute_surface_grid, compute_position

    switched = _still_players(1000, lambda f: f >= 500)
    still = _still_players(1000, lambda f: False)
    for p in PLAYERS:
        a = compute_position(switched, None, p)
        b = compute_position(still, None, p)
        assert a["coverage"] == b["coverage"], p
        assert a["surface_pct"] == b["surface_pct"], p
    # counter-test: a player who really moves across his half covers more
    moving = still.copy()
    j1 = moving["player"] == "J1"
    moving.loc[j1, "x_m"] = np.linspace(0.5, 9.5, j1.sum())
    moving.loc[j1, "y_m"] = np.linspace(0.5, 9.5, j1.sum())
    m = compute_position(moving, None, "J1")["coverage"]
    s = compute_position(still, None, "J1")["coverage"]
    assert m["vertical_pct"] > s["vertical_pct"] and m["horizontal_pct"] > s["horizontal_pct"]
    # surface never above 100 %, even after changing ends: the whole court,
    # 1 s in every spot, is the whole own half
    whole = [{"x_m": x / 2, "y_m": y / 2} for x in range(21) for y in range(41)]
    assert _compute_surface_grid(pd.DataFrame(whole * FPS)) == 100
    # counter-test: crossing every spot in one frame covers nothing
    assert _compute_surface_grid(pd.DataFrame(whole)) == 0


def test_surface_does_not_depend_on_the_heatmap_csv():
    """The heatmap CSV only lists the visited cells: its share of rows is not
    the court covered.  The surface is the fixed half-court grid."""
    from spovio_metrics.position import compute_position

    pf = _still_players(100, lambda f: False)  # 4 s on one spot each
    visited_only = pd.DataFrame([{"player": "J1", "view": "folded", "x_from_m": 7.5,
                                  "x_to_m": 7.75, "y_from_m": 3.0, "y_to_m": 3.25,
                                  "seconds": 4.0}])
    with_csv = compute_position(pf, visited_only, "J1")["surface_pct"]
    assert with_csv == compute_position(pf, None, "J1")["surface_pct"] == 0.2  # 1 cell of 400


def _one_shot(hitter, hit_xy, bounce_xy):
    hits = pd.DataFrame({
        "frame": [100, 105, 112], "t_s": [4.0, 4.2, 4.48],
        "event": ["player_hit", "net_crossing", "floor_bounce"],
        "player": [hitter, None, None],
        "X": [hit_xy[0], 5.0, bounce_xy[0]], "Y": [hit_xy[1], 10.0, bounce_xy[1]],
        "speed_out_ms": [12.0, np.nan, np.nan], "in_rally": [True] * 3,
        "stroke": ["", None, None], "speed_in_ms": [np.nan] * 3,
    })
    seq = EventSeq(hits)
    seq.half[0] = "low" if hit_xy[1] < 10 else "high"
    return hits, seq


def test_shot_direction_is_the_same_from_both_ends():
    """The same shot (seen by the hitter) gets the same direction at each end."""
    from spovio_metrics.shots import compute_shots

    def aim(hit_xy, bounce_xy):
        hits, seq = _one_shot("J1", hit_xy, bounce_xy)
        return compute_shots(hits, "J1", seq)

    near = aim((7.5, 3.0), (8.5, 14.0))
    far = aim((2.5, 17.0), (1.5, 6.0))  # the same shot, mirrored
    assert near["hit_aiming"] == far["hit_aiming"]
    # counter-test: the opposite direction at the same end is not the same
    assert aim((7.5, 3.0), (1.5, 14.0))["hit_aiming"] != near["hit_aiming"]
    # the dots stay where the ball landed
    assert far["target_map"][0]["x"] == 1.5


def test_shot_direction_is_read_from_the_hitter_s_right():
    """Facing the net from the low half, the hitter's right is the small x
    (the 1st serve of each game, always served from the right, stands there:
    33 of 33 on LIONSadokAttia1).  "Vers la droite" is drive_side_pct."""
    from spovio_metrics.shots import compute_shots

    def aim(hit_xy, bounce_xy):
        hits, seq = _one_shot("J1", hit_xy, bounce_xy)
        return compute_shots(hits, "J1", seq)["hit_aiming"]

    to_right = {"drive_side_pct": 100.0, "backhand_side_pct": 0.0, "center_pct": 0.0}
    assert aim((5.0, 3.0), (1.5, 14.0)) == to_right    # low half -> small x
    assert aim((5.0, 17.0), (8.5, 6.0)) == to_right    # high half -> large x
    # counter-test: the other way is to his left
    assert aim((5.0, 3.0), (8.5, 14.0))["backhand_side_pct"] == 100.0


def test_sprints_ignore_one_frame_tracking_jumps():
    from spovio_metrics.intensity import _detect_sprints

    n = 400
    speed = np.full(n, 1.0)
    speed[[50, 120, 200, 300]] = 6.0        # single-frame jumps: not sprints
    speed[250:265] = 4.0                     # a real 0.6 s sprint
    pdf = pd.DataFrame({"frame": np.arange(n), "speed_ms": speed})
    sp = _detect_sprints(pdf)
    assert sp["count"] == 1
    assert sp["max_speed_kmh"] == pytest.approx(4.0 * 3.6)


def test_ball_dropped_in_own_half_is_not_well_targeted():
    from spovio_metrics.events import FrameIndex
    from spovio_metrics.summary import _compute_targeting_score

    pf = _still_players(200, lambda f: False)
    fidx = FrameIndex(pf)
    ball = pd.DataFrame({"frame": [0]})
    own = pd.DataFrame({
        "frame": [100, 110], "event": ["player_hit", "floor_bounce"],
        "player": ["J1", None], "X": [7.5, 5.0], "Y": [3.0, 1.0],
    })
    seq = EventSeq(own)
    seq.half[0] = "low"
    assert _compute_targeting_score(seq, fidx, ball, "J1") == 0
    # counter-test: a ball placed far from both opponents scores high
    good = own.assign(Y=[3.0, 12.0], X=[7.5, 9.5])
    seq = EventSeq(good)
    seq.half[0] = "low"
    assert _compute_targeting_score(seq, fidx, ball, "J1") >= 90


def test_players_file_without_times(match_csvs):
    """Times are rebuilt from the frame numbers instead of failing."""
    csvs = dict(match_csvs)
    csvs["players_frames"] = csvs["players_frames"].drop(columns="t")
    a = compute_all(csvs)["analytics"]
    b = compute_all(match_csvs)["analytics"]
    assert a["intensity"] == b["intensity"]


def test_points_list_is_the_score(analytics, match_csvs):
    """The per-point list (used to check against the video) is the score."""
    points = compute_all(match_csvs)["points"]
    for team in "AB":
        assert sum(p["winning_team"] == team for p in points) == analytics["match_stats"][team]["points_won"]


@pytest.mark.parametrize("team", ["A", "B"])
def test_team_sprints_are_the_intensity_sprints(analytics, team):
    """Onglet Équipe and onglet Intensité count the same sprints."""
    p1, p2 = TEAM_PLAYERS[team]
    details = analytics["team"][team]["effort_details"]
    n1 = analytics["intensity"][p1]["sprints"]["count"]
    n2 = analytics["intensity"][p2]["sprints"]["count"]
    if n1 + n2:
        assert details["sprints"][p1] == pytest.approx(n1 / (n1 + n2) * 100, abs=1)
    for part in details.values():
        assert sum(part.values()) in (0, 100)


def test_ball_that_came_back_is_not_determined():
    """The point goes to the opponents, but the shot is not called 'Rebond au sol'."""
    from spovio_metrics.shots import shot_calls

    hits = pd.DataFrame({
        "frame": [100, 105, 112, 125, 132], "t_s": [4.0, 4.2, 4.48, 5.0, 5.28],
        "event": ["player_hit", "net_crossing", "floor_bounce", "net_crossing", "floor_bounce"],
        "player": ["J1", None, None, None, None],
        "X": [7.5, 5.0, 5.0, 5.0, 5.0], "Y": [3.0, 10.0, 14.0, 10.0, 6.0],
    })
    seq = EventSeq(hits)
    seq.half[0] = "low"
    rallies = pd.DataFrame([{"rally": 1, "server": "J1", "start_frame": 100, "end_frame": 160}])
    outcomes = compute_rally_outcomes(rallies, seq)
    assert outcomes[0]["end_kind"] == "missed_hit" and not outcomes[0]["sure"]
    assert shot_calls(seq, outcomes, "J1") == {0: "incertain"}
    # counter-test: a sure winner keeps its in-play status
    sure = hits.iloc[:3]
    seq = EventSeq(sure)
    seq.half[0] = "low"
    outcomes = compute_rally_outcomes(rallies, seq)
    assert outcomes[0]["sure"] and shot_calls(seq, outcomes, "J1") == {0: "rebond_sol"}


def _pair_frames(n, j1_speed, j2_speed):
    return pd.DataFrame([
        {"frame": f, "player": p, "x_m": 2.5 + 5 * (p == "J1") + (f % 2) * 0.1, "y_m": 3.0,
         "speed_ms": (j1_speed if p == "J1" else j2_speed)(f)}
        for f in range(n) for p in ("J1", "J2")])


def test_effort_split_without_enough_sprints_is_even():
    """Equal shots and distance, no sprint (or one): no imbalance to report."""
    from spovio_metrics.team import _effort_split, _partner_advice

    hits = pd.DataFrame({"event": ["player_hit"] * 4, "player": ["J1", "J2", "J1", "J2"],
                         "in_rally": [True] * 4})
    calm = _pair_frames(600, lambda f: 1.0, lambda f: 1.0)
    one = _pair_frames(600, lambda f: 4.0 if 100 <= f < 115 else 1.0, lambda f: 1.0)
    for pf in (calm, one):
        effort = _effort_split(pf, hits, "J1", "J2")
        # (the single sprint still adds a little distance: 52 / 48)
        assert abs(effort["overall"]["J1"] - 50) <= 2, effort
        assert "Rééquilibrez" not in _partner_advice(80, effort, 30, 30)
    assert _effort_split(calm, hits, "J1", "J2")["overall"] == {"J1": 50, "J2": 50}
    # counter-test: J1 does every sprint of many, the split leans to J1
    many = _pair_frames(1200, lambda f: 4.0 if f % 100 < 15 else 1.0, lambda f: 1.0)
    effort = _effort_split(many, hits, "J1", "J2")
    assert effort["details"]["sprints"] == {"J1": 100, "J2": 0}
    assert effort["overall"]["J1"] > 60


def test_one_more_sprint_never_lowers_the_effort_share():
    """J1 hits 70 % of the shots: each extra sprint of his raises (or keeps) his share."""
    from spovio_metrics.team import _effort_split

    hits = pd.DataFrame({"event": ["player_hit"] * 10, "player": ["J1"] * 7 + ["J2"] * 3,
                         "in_rally": [True] * 10})
    shares = []
    for n in range(4):  # 0, 1, 2, 3 sprints for J1, none for J2
        pf = _pair_frames(1200, lambda f, n=n: 4.0 if f % 300 < 15 and f // 300 < n else 1.0,
                          lambda f: 1.0)
        shares.append(_effort_split(pf, hits, "J1", "J2")["overall"]["J1"])
    assert shares == sorted(shares), shares
    assert shares[0] == 57  # (70 shots + 50 distance + 50 no sprint) / 3


# --- Production mode: tracking errors are missing values, not measures ---

def _rally_with_cut(teams_after, gap_s, end_reason="ball lost"):
    """A point cut after its 2nd hit (double bounce), then hits by *teams_after*
    every *gap_s* seconds, inside one AI rally."""
    team_player = {"A": "J1", "B": "J3"}
    rows = [(100, "player_hit", "J1", True), (130, "player_hit", "J3", True),
            (150, "floor_bounce", None, True), (160, "floor_bounce", None, True)]
    f = 160
    for t in teams_after:
        f += int(gap_s * FPS)
        rows.append((f, "player_hit", team_player[t], False))
    hits = pd.DataFrame(rows, columns=["frame", "event", "player", "in_rally"])
    hits["t_s"] = hits["frame"] / FPS
    rallies = pd.DataFrame([{"rally": 1, "server": "J1", "start_frame": 110,
                             "end_frame": f + 10, "end_reason": end_reason}])
    return hits, rallies


def test_play_going_on_after_the_point_cut_is_counted():
    from spovio_metrics.rallies import played_on_hits

    hits, rallies = _rally_with_cut("ABAB", 1.2)
    seq = EventSeq(hits)
    assert played_on_hits(rallies, seq) == [4, 5, 6, 7]


def test_ball_pickups_after_the_point_are_not_counted():
    from spovio_metrics.rallies import played_on_hits

    # one or two hits, slow hits, same team twice, a rebuilt rally: no play
    for teams, gap, reason in [("A", 1.2, "ball lost"), ("AB", 1.2, "ball lost"),
                               ("ABA", 4.0, "ball lost"), ("AAB", 1.2, "ball lost"),
                               ("ABAB", 1.2, "estimated")]:
        hits, rallies = _rally_with_cut(teams, gap, reason)
        assert played_on_hits(rallies, EventSeq(hits)) == [], (teams, gap, reason)


def test_impossible_speeds_are_missing_not_measured():
    from spovio_metrics.constants import BALL_SPEED_MAX_KMH, PLAYER_SPEED_MAX_KMH
    from spovio_metrics.pipeline import _cap_speed

    ball = _cap_speed(pd.Series([259.9 / 3.6, 153.1 / 3.6, np.nan]), BALL_SPEED_MAX_KMH)
    assert np.isnan(ball[0]) and round(ball[1] * 3.6, 1) == 153.1 and np.isnan(ball[2])
    player = _cap_speed(pd.Series([40 / 3.6, 25.8 / 3.6]), PLAYER_SPEED_MAX_KMH)
    assert np.isnan(player[0]) and round(player[1] * 3.6, 1) == 25.8


def test_unmeasured_values_are_none_never_zero():
    from spovio_metrics.team import _empty_team, compute_team_coordination

    empty = _empty_team("J1", "J2")
    assert empty["effort_split"] == {"J1": None, "J2": None}
    assert empty["avg_distance_m"] is None
    only_j1 = pd.DataFrame({"frame": [0, 1], "player": ["J1", "J1"],
                            "x_m": [5.0, 5.0], "y_m": [3.0, 3.0]})
    assert compute_team_coordination(only_j1, "A")["avg_dist_m"] is None


def _hit_zone_of(dist_to_net_by_frame):
    """Hit zone counts of one J1 hit at frame 100, J1 at the given distances
    to the net (frames 98..102)."""
    from spovio_metrics.cross import compute_cross_csv
    from spovio_metrics.events import FrameIndex

    pf = pd.DataFrame({"frame": list(range(98, 103)), "player": "J1", "x_m": 5.0,
                       "y_m": [10 - d for d in dist_to_net_by_frame], "speed_ms": 0.0})
    pf["t"] = pf["frame"] / FPS
    hits = pd.DataFrame({"frame": [100], "t_s": [4.0], "event": ["player_hit"],
                         "player": ["J1"], "X": [5.0], "Y": [4.0], "in_rally": [True]})
    return compute_cross_csv(FrameIndex(pf), EventSeq(hits), None, [], None, "J1")["hit_zone"]["counts"]


def test_hit_zone_reads_the_player_at_the_hit():
    """The zone is where the player stands when he hits, not 2 frames before."""
    # moving back: 5.9 m two frames before the hit, 6.1 m at the hit
    assert _hit_zone_of([5.9, 5.95, 6.1, 6.2, 6.3]) == {"net": 0, "mid": 0, "back": 1}
    # counter-test: standing still at 4 m is mid-court
    assert _hit_zone_of([4.0] * 5) == {"net": 0, "mid": 1, "back": 0}


def _one_player_speeds(speeds):
    rows = [{"frame": f, "t": f / FPS, "player": "J1", "x_m": 5.0, "y_m": 3.0,
             "speed_ms": v, "in_play": True} for f, v in enumerate(speeds)]
    return pd.DataFrame(rows)


def test_missing_speeds_are_not_stops():
    """A missing speed is unknown, not 0 m/s: it does not inflate the load nor
    add "faible" time."""
    from spovio_metrics.intensity import compute_intensity

    rng = np.random.default_rng(0)
    speeds = 2.5 + 0.2 * rng.standard_normal(1500)
    full = compute_intensity(_one_player_speeds(speeds), 60.0, "J1")
    holed = speeds.copy()
    holed[rng.random(len(holed)) < 0.2] = np.nan  # 20 % of the frames lost
    gaps = compute_intensity(_one_player_speeds(holed), 60.0, "J1")
    assert gaps["player_load"] == pytest.approx(full["player_load"], rel=0.15)
    assert gaps["distribution"] == full["distribution"]
    # counter-test: real stops (0 m/s) do raise the load
    stops = speeds.copy()
    stops[::5] = 0.0
    assert compute_intensity(_one_player_speeds(stops), 60.0, "J1")["player_load"] > 1.5 * full["player_load"]


@pytest.mark.parametrize("serve_player", ["J3", 3, "3", 3.0])
def test_serve_player_in_any_format(serve_player):
    """serves_all may name the server 'J3' or 3: both rebuild his rallies."""
    from spovio_metrics.pipeline import _add_far_team_rallies

    rallies = pd.DataFrame([{"rally": 1, "server": "J1", "start_frame": 0, "end_frame": 100}])
    serves = pd.DataFrame([{"frame_hit": 200, "serve_player": serve_player}])
    pf = pd.DataFrame({"frame": [0, 400]})
    out = _add_far_team_rallies(rallies, serves, pf)
    assert list(out["server"]) == ["J1", "J3"]


def test_return_without_measured_height_has_no_type():
    """A return whose height over the net was not recorded is not a flat return."""
    from spovio_metrics.events import _clearance_after

    seq = EventSeq(pd.DataFrame([
        {"frame": 0, "event": "player_hit", "player": "J3", "X": 5.0, "Y": 15.0},
        {"frame": 10, "event": "net_crossing", "X": 5.0, "Y": 10.0},
    ]))
    assert np.isnan(_clearance_after(seq, 0))
    measured = EventSeq(pd.DataFrame([
        {"frame": 0, "event": "player_hit", "player": "J3", "X": 5.0, "Y": 15.0},
        {"frame": 10, "event": "net_crossing", "X": 5.0, "Y": 10.0, "clearance_over_net_m": 0.6},
    ]))
    assert _clearance_after(measured, 0) == 0.6


def test_heatmap_replay_follows_the_player_over_time():
    """The Heatmap replay sums the time spent in each 0.5 m cell slice by
    slice: before half-time only the first spot is lit, the far end is read
    in the player's own half, and missing positions count for nothing."""
    from spovio_metrics.position import heatmap_replay

    n = 250  # 10 s per spot at 25 fps
    pf = pd.DataFrame({
        "frame": np.arange(3 * n),
        "player": "J1",
        # 1st spot (2.2, 2.2); 2nd spot at the far end (7.8, 17.8) = (2.2, 2.2)
        # in his own half; 3rd stretch: position lost
        "x_m": [2.2] * n + [7.8] * n + [np.nan] * n,
        "y_m": [2.2] * n + [17.8] * n + [np.nan] * n,
    })
    rep = heatmap_replay(pf, "J1", duration_s=30.0)
    assert rep["bins"] == 60 and rep["bin_s"] == 0.5
    assert [(c["x"], c["y"]) for c in rep["cells"]] == [(2.25, 2.25)]
    slices = dict(rep["cells"][0]["s"])
    assert sum(v for i, v in slices.items() if i < 20) == 10.0    # first 10 s
    assert sum(slices.values()) == 20.0                          # lost frames: 0
    # counter-test: a player never tracked has no replay
    assert heatmap_replay(pf, "J2", duration_s=30.0) is None
    assert heatmap_replay(pf.assign(x_m=np.nan), "J1", duration_s=30.0) is None


def test_missed_first_serve_gets_the_kind_the_ai_saw():
    """A missed 1st serve is a sure fault; the ball the AI saw end it gives
    its kind even on a doubtful detection (glass at floor level), so the
    views show it as a glass / net ball.  Only an unseen kind (the ball seen
    landing in) stays "faute_service"."""
    from spovio_metrics.shots import shot_calls

    hits = pd.DataFrame({
        "frame": [100], "t_s": [4.0], "event": ["player_hit"], "player": ["J1"],
        "X": [3.0], "Y": [1.0], "in_rally": [True],
    })
    seq = EventSeq(hits)

    def call(end_kind, sure):
        fault = {"hit_positions": [0], "end_kind": end_kind, "sure": sure, "server": "J1"}
        return shot_calls(seq, [], "J1", [fault])[0]

    assert call("wall", False) == "directe_vitre"
    assert call("wall", True) == "directe_vitre"
    assert call("net", True) == "balle_au_filet"
    assert call("own_side", True) == "balle_au_filet"
    assert call("out", False) == "dehors"
    # counter-test: the AI saw the serve land in: the kind of fault is unknown
    assert call("winner", True) == "faute_service"
    assert call("missed_hit", False) == "faute_service"
