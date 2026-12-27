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
# Sprints added to each partner before the sprint share enters the effort split
# (few sprints give no real imbalance, see team._effort_split)
EFFORT_SPRINT_PRIOR = 5
# Above these speeds a value is a tracking error, not a measure: it is read
# as missing (never shown, never averaged).  A padel player tops out near
# 25 km/h; the fastest padel smashes are well under 180 km/h.
PLAYER_SPEED_MAX_KMH = 30.0
BALL_SPEED_MAX_KMH = 180.0
# Play goes on after the point cut when at least PLAY_ON_MIN_HITS hits follow
# each other, each by the other team within PLAY_ON_MAX_GAP_S (9 in 10
# exchanges inside points are faster); ball pickups are 1-2 slow hits
PLAY_ON_MAX_GAP_S = 3.0
PLAY_ON_MIN_HITS = 3
# Surface covered: cells of SURFACE_CELL_M of the player's own half where he
# spent at least SURFACE_MIN_S (a cell crossed in one frame is not covered)
SURFACE_CELL_M = 0.5
SURFACE_MIN_S = 0.5

# Heatmap replay: time spent in each cell of the player's own half (0.5 m
# cells, as for the surface), in HEAT_REPLAY_BINS equal slices of the video
HEAT_REPLAY_BINS = 60

# Handedness of the AI's court frame: a player in the low half (y < NET_Y)
# facing the net has his right on the small x side (in the high half, on the
# large x side).  Checked on the videos and on the 1st serve of each game
# (always served from the right): 33 of 33 on LIONSadokAttia1.
RIGHT_IS_LOW_X_IN_LOW_HALF = True
# Intensity buckets (m/s)
INTENSITY_LOW = 1.5
INTENSITY_HIGH = 3.5
# Default player weight for calorie calc
DEFAULT_WEIGHT_KG = 75
MET_PADEL = 8.0
# Court zones by distance to the net (m), the same for every metric and end
NET_ZONE_M = 3.0  # closer: at the net (attack)
BACK_ZONE_M = 6.0  # farther: at the back (defence); in between: mid-court
# A player's max speed is read on a rolling median: one-frame tracking jumps
# would otherwise give 26+ km/h "sprints" the sprint detection never sees
SPEED_SMOOTH_FRAMES = 5
# Ball in play: from the serve to this long after the rally's last hit
BALL_IN_PLAY_AFTER_HIT_S = 2.0
# The serve hit is recorded up to a few frames before the rally / serve frame
SERVE_HIT_LEAD_S = 0.4
# A 2nd serve follows the missed 1st serve within this delay
SECOND_SERVE_MAX_GAP_S = 15.0
# Accelerations: speed median over 0.5 s (tracking bursts of a few frames
# removed); positions this far outside the court are tracking errors
ACCEL_SMOOTH_FRAMES = 13
OFF_COURT_MARGIN_M = 0.5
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
