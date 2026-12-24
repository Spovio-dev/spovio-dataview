"""Shared fixtures: a tiny synthetic padel match with known outcomes.

Court convention (same as the pipeline): 10 m x 20 m, net at y = 10,
team A (J1, J2) plays y < 10, team B (J3, J4) plays y > 10.

Rallies and their expected result:

1. J1 serves, J3 returns, J2 hits the net             -> B wins (J2 net error)
2. J1 serves, nobody returns                          -> A wins (J1 ace)
3. J4 serves, J1 hits the opponents' glass directly   -> B wins (J1 glass error)
4. J3 serves, J2 returns, J4 hits a winner            -> B wins (J4 winner)
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

N_FRAMES = 900
HOME = {"J1": (3.0, 3.0), "J2": (7.0, 3.0), "J3": (3.0, 17.0), "J4": (7.0, 17.0)}


def _ev(frame, event, player=None, x=np.nan, y=np.nan, speed=np.nan, clearance=np.nan):
    return {
        "frame": frame,
        "t_s": frame / 25,
        "event": event,
        "player": player,
        "X": x,
        "Y": y,
        "speed_out_ms": speed,
        "clearance_over_net_m": clearance,
        "stroke": None,
    }


def make_hits() -> pd.DataFrame:
    rows = [
        # Rally 1 — J2 hits the net
        _ev(100, "player_hit", "J1", 3.0, 2.0, 20.0),
        _ev(110, "net_crossing", x=4.0, y=10.0, clearance=0.8),
        _ev(120, "floor_bounce", x=5.0, y=14.0),
        _ev(130, "player_hit", "J3", 5.0, 15.0, 18.0),
        _ev(140, "net_crossing", x=5.0, y=10.0, clearance=2.5),
        _ev(150, "floor_bounce", x=6.0, y=5.0),
        _ev(160, "player_hit", "J2", 6.0, 4.0, 15.0),
        _ev(165, "net_hit", x=6.0, y=10.0),
        # Rally 2 — J1 ace
        _ev(300, "player_hit", "J1", 3.0, 2.0, 25.0),
        _ev(310, "net_crossing", x=4.0, y=10.0, clearance=0.9),
        _ev(320, "floor_bounce", x=5.0, y=14.0),
        # Rally 3 — J1 sends the ball straight into the back glass of team B
        _ev(500, "player_hit", "J4", 7.0, 18.0, 22.0),
        _ev(510, "net_crossing", x=6.0, y=10.0, clearance=0.7),
        _ev(520, "floor_bounce", x=5.0, y=6.0),
        _ev(530, "player_hit", "J1", 5.0, 5.0, 30.0),
        _ev(540, "net_crossing", x=5.0, y=10.0, clearance=1.2),
        _ev(545, "wall_Y20", x=5.0, y=20.0),
        # Rally 4 — J4 winner
        _ev(700, "player_hit", "J3", 3.0, 18.0, 21.0),
        _ev(710, "net_crossing", x=4.0, y=10.0, clearance=0.8),
        _ev(720, "floor_bounce", x=6.0, y=5.0),
        _ev(730, "player_hit", "J2", 6.0, 4.0, 16.0),
        _ev(740, "net_crossing", x=5.0, y=10.0, clearance=3.0),
        _ev(750, "floor_bounce", x=5.0, y=15.0),
        _ev(760, "player_hit", "J4", 5.0, 16.0, 28.0),
        _ev(770, "net_crossing", x=5.0, y=10.0, clearance=0.6),
        _ev(780, "floor_bounce", x=2.0, y=4.0),
    ]
    return pd.DataFrame(rows)


def make_players_frames() -> pd.DataFrame:
    rng = np.random.default_rng(0)
    rows = []
    for frame in range(N_FRAMES):
        for player, (hx, hy) in HOME.items():
            phase = frame / 50.0 + int(player[1])
            x = hx + 0.8 * np.sin(phase)
            y = hy + 1.2 * np.cos(phase)
            speed = abs(1.5 * np.sin(phase * 2)) + rng.uniform(0, 0.3)
            rows.append({
                "frame": frame, "t": frame / 25, "player": player,
                "x_m": round(x, 3), "y_m": round(y, 3),
                "speed_ms": round(speed, 3), "in_play": True,
            })
    return pd.DataFrame(rows)


def make_rallies() -> pd.DataFrame:
    return pd.DataFrame([
        {"rally": 1, "server": "J1", "start_frame": 95, "end_frame": 200, "duration_s": 4.2,
         "end_reason": "next serve", "side": "right"},
        {"rally": 2, "server": "J1", "start_frame": 295, "end_frame": 400, "duration_s": 4.2,
         "end_reason": "next serve", "side": "left"},
        {"rally": 3, "server": "J4", "start_frame": 495, "end_frame": 600, "duration_s": 4.2,
         "end_reason": "next serve", "side": "right"},
        {"rally": 4, "server": "J3", "start_frame": 695, "end_frame": 800, "duration_s": 4.2,
         "end_reason": "ball lost", "side": "left"},
    ])


SWITCH_FRAME = 450  # between rally 2 and rally 3
_MIRRORED_WALL = {"wall_Y0": "wall_Y20", "wall_Y20": "wall_Y0", "wall_X0": "wall_X10", "wall_X10": "wall_X0"}


def switch_ends(csvs: dict, from_frame: int = SWITCH_FRAME) -> dict:
    """The same match, except both teams change ends at *from_frame*.

    Padel teams swap halves after odd games: from then on every position and
    ball event is the old one rotated 180° around the court centre.
    """
    out = dict(csvs)
    pf = csvs["players_frames"].copy()
    late = pf["frame"] >= from_frame
    pf.loc[late, "x_m"] = 10 - pf.loc[late, "x_m"]
    pf.loc[late, "y_m"] = 20 - pf.loc[late, "y_m"]
    hits = csvs["hits_events"].copy()
    late = hits["frame"] >= from_frame
    hits.loc[late, "X"] = 10 - hits.loc[late, "X"]
    hits.loc[late, "Y"] = 20 - hits.loc[late, "Y"]
    hits.loc[late, "event"] = hits.loc[late, "event"].replace(_MIRRORED_WALL)
    out["players_frames"], out["hits_events"] = pf, hits
    return out


@pytest.fixture
def match_csvs() -> dict[str, pd.DataFrame | None]:
    return {
        "players_frames": make_players_frames(),
        "hits_events": make_hits(),
        "rallies_selected": make_rallies(),
        "ball3d_xyz": None,
        "all_events": None,
        "players_heatmap_cells": None,
        "hits_rich": None,
        "net_passes": None,
        "player_hand": None,
        "players_stats": None,
        "serves_selected": None,
        "serves_all": None,
    }


@pytest.fixture
def match_dir(tmp_path: Path) -> Path:
    """The synthetic match written as CSV files, as the pipeline would."""
    d = tmp_path / "data" / "test-match"
    d.mkdir(parents=True)
    make_players_frames().to_csv(d / "players_frames.csv", index=False)
    make_hits().to_csv(d / "hits_events (3).csv", index=False)
    make_rallies().to_csv(d / "rallies_selected.csv", index=False)
    return d
