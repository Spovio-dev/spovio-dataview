"""Court geometry, team layout and tuning thresholds."""

from __future__ import annotations

FPS = 25
DT = 1.0 / FPS  # 0.04 s per frame
NET_Y = 10.0  # metres — net position on the Y axis
COURT_WIDTH = 10.0
COURT_LENGTH = 20.0
TEAM_PLAYERS = {"A": ["J1", "J2"], "B": ["J3", "J4"]}
PLAYER_TEAM = {"J1": "A", "J2": "A", "J3": "B", "J4": "B"}
PLAYER_SLOT = {"J1": 1, "J2": 2, "J3": 3, "J4": 4}
# Sprint detection
SPRINT_SPEED_THRESHOLD = 2.5  # m/s  (~9 km/h) — padel has short bursts
SPRINT_MIN_FRAMES = 8  # 0.32 s
# Intensity buckets (m/s)
INTENSITY_LOW = 1.5
INTENSITY_HIGH = 3.5
# Default player weight for calorie calc
DEFAULT_WEIGHT_KG = 75
MET_PADEL = 8.0
# Partner distance optimal band (m)
PARTNER_DIST_MIN = 5.0
PARTNER_DIST_MAX = 7.0
# A gap of missing rows longer than this is not counted as movement time
MAX_GAP_FRAMES = 5
# Shot outcomes (see classify_shot) that end the point against the hitter
SHOT_ERRORS = ("net", "own_side", "wall", "out")
# The AI is not 100% reliable (see events.judge_shot)
NET_MARGIN_M = 0.7  # a bounce this close to the net may be a net ball
WALL_MARGIN_M = 0.5  # a bounce this close to a glass may be a glass hit
BALL_CAME_BACK_FRAMES = 15  # two net crossings this far apart: the ball came back
PREDICTED_METHODS = ("predicted-flight", "hole-predicted")  # placed, not seen
