"""Hits of a match whose sound the AI could not analyse (spovio_metrics.nosound).

Measured on MATCCH-24-12 (local data, not versioned): its candidates with the
sound removed give 41 points instead of 44, 38 of the 41 with the same
winner; about 87 % of the AI's hits are found, about 82 % of the hits kept
are AI hits.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from conftest import make_hits
from spovio_metrics import compute_all
from spovio_metrics.nosound import SAME_STROKE_FRAMES, hits_without_sound, sound_was_missing


def _cand(frame, player, why="missing: sound", src="proximity", score=2.0, kind="not_hit", sound_t=np.nan):
    return {"frame": frame, "t_s": frame / 25, "player": player, "why": why, "src": src,
            "score": score, "kind": kind, "sound_t": sound_t}


def test_sound_missing_only_when_no_hit_and_no_sound_at_all():
    silent = pd.DataFrame([_cand(100, 1), _cand(140, 3)])
    assert sound_was_missing(silent)
    # counter-tests: the AI validated a hit, or it heard something
    assert not sound_was_missing(pd.DataFrame([_cand(100, 1), _cand(140, 3, kind="hit")]))
    assert not sound_was_missing(pd.DataFrame([_cand(100, 1), _cand(140, 3, sound_t=5.6)]))
    assert not sound_was_missing(pd.DataFrame([{"frame": 1, "player": 1}]))  # no AI labels


def test_only_candidates_missing_just_the_sound_are_kept():
    cands = pd.DataFrame([
        _cand(100, 1),                                        # ball + swing seen
        _cand(200, 3, why="missing: ball, sound"),            # no ball change
        _cand(300, 2, why="missing: swing, sound"),           # no swing
        _cand(400, 4, why="the ball is on the other side of the net than the hitter"),
        _cand(500, 1, src="sound"),                           # comes from a sound
        _cand(600, 3, src="serve"),                           # a serve
    ])
    hits = hits_without_sound(cands)
    assert hits["frame"].tolist() == [100, 600]
    assert set(hits["kind"]) == {"hit"} and set(hits["confidence"]) == {"no_sound"}


def test_one_hit_per_stroke():
    """Candidates of one player a few frames apart are one stroke (best score
    kept); another player, or the same player later, is another hit."""
    w = SAME_STROKE_FRAMES
    cands = pd.DataFrame([
        _cand(100, 1, score=1.0), _cand(108, 1, score=2.5), _cand(100 + w, 1, score=0.5),
        _cand(110, 2, score=1.0),            # partner, same moment: kept
        _cand(108 + w + 20, 1, score=1.0),   # same player, later: kept
    ])
    hits = hits_without_sound(cands)
    assert sorted(zip(hits["frame"], hits["player"])) == [(108, 1), (110, 2), (108 + w + 20, 1)]


def _silent_match(match_csvs, **cand_kw):
    """The synthetic match as the AI exports it when the sound is missing:
    every hit is a rejected candidate ("missing: sound"), the ball events
    are in all_events."""
    rows = make_hits()
    is_hit = rows["event"] == "player_hit"
    cands = rows[is_hit].drop(columns=["event"]).rename(
        columns={"X": "ball_X", "Y": "ball_Y", "speed_out_ms": "speed_after"})
    labels = {"kind": "not_hit", "why": "missing: sound", "src": "proximity", "score": 2.0,
              "sound_t": np.nan, **cand_kw}
    cands = cands.assign(**labels)
    csvs = dict(match_csvs)
    csvs["hits_events"] = cands
    csvs["all_events"] = rows[~is_hit].drop(columns=["player", "stroke", "speed_out_ms"])
    return csvs


def test_silent_match_gets_its_points_back(match_csvs):
    ref = compute_all(match_csvs)
    res = compute_all(_silent_match(match_csvs))
    assert res["analytics"]["hits_source"] == "no_sound"
    assert ref["analytics"]["hits_source"] == "ai"
    assert [(p["winning_team"], p["last_hitter"]) for p in res["points"]] == \
        [(p["winning_team"], p["last_hitter"]) for p in ref["points"]]
    assert {j: s["total"] for j, s in res["analytics"]["shots"].items()} == \
        {j: s["total"] for j, s in ref["analytics"]["shots"].items()}


def test_a_match_with_sound_and_no_hit_stays_without_hits(match_csvs):
    """Counter-test: the AI heard the match and rejected every candidate, so
    the candidates are not turned into hits."""
    res = compute_all(_silent_match(match_csvs, sound_t=1.0))
    assert res["analytics"]["hits_source"] == "ai"
    assert res["points"] == []
