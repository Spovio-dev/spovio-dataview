"""Teams change ends during a padel match: point outcomes must not depend on it."""

from __future__ import annotations

import pytest

from spovio_metrics import compute_all
from spovio_metrics.events import EventSeq, FrameIndex
from spovio_metrics.rallies import compute_rally_outcomes

from conftest import make_hits, make_players_frames, make_rallies, switch_ends

PLAYERS = ("J1", "J2", "J3", "J4")


@pytest.fixture
def before(match_csvs):
    return compute_all(match_csvs)["analytics"]


@pytest.fixture
def after(match_csvs):
    return compute_all(switch_ends(match_csvs))["analytics"]


def test_rally_outcomes_survive_an_end_change(match_csvs):
    switched = switch_ends(match_csvs)
    seq = EventSeq(switched["hits_events"])
    seq.set_hitter_halves(FrameIndex(switched["players_frames"]))
    outcomes = compute_rally_outcomes(make_rallies(), seq)
    assert [(o["rally"], o["end_kind"], o["winning_team"]) for o in outcomes] == [
        (1, "net", "B"),
        (2, "winner", "A"),
        (3, "wall", "B"),    # J1, now at y > 10, sends it into the glass at y = 0
        (4, "winner", "B"),  # J4, now at y < 10, lands it in the half at y > 10
    ]


def test_match_stats_do_not_depend_on_the_ends(before, after):
    assert after["match_stats"] == before["match_stats"]


@pytest.mark.parametrize("player", PLAYERS)
def test_contribution_does_not_depend_on_the_ends(before, after, player):
    assert after["contribution"][player] == before["contribution"][player]


@pytest.mark.parametrize("player", PLAYERS)
def test_serve_and_return_do_not_depend_on_the_ends(before, after, player):
    assert after["serve_returns"][player] == before["serve_returns"][player]


def test_hitter_half_comes_from_the_tracked_position():
    seq = EventSeq(make_hits())
    seq.set_hitter_halves(FrameIndex(make_players_frames()))
    hits = [k for k in range(seq.n) if seq.is_hit(k)]
    expected = {"J1": "low", "J2": "low", "J3": "high", "J4": "high"}
    assert all(seq.half[k] == expected[seq.player[k]] for k in hits)


def test_unknown_position_falls_back_to_the_starting_half():
    seq = EventSeq(make_hits())  # no tracking attached
    assert seq.hitter_half(0, "A") == "low"
    assert seq.hitter_half(0, "B") == "high"


@pytest.mark.parametrize("player", ["J1", "J2", "J3", "J4"])
def test_position_timeline_does_not_depend_on_the_ends(before, after, player):
    # the change happens inside the first 30 s slice: still the same distances
    assert after["position"][player]["timeline"] == before["position"][player]["timeline"]
