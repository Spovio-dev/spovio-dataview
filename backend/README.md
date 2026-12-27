# SPOVIO Backend — Padel Match Analytics API

Flask API that reads the CSV files produced by the SPOVIO IA pipeline, computes
the match metrics and serves them to the React frontend.

## Setup

```bash
cd backend
pip install -r requirements.txt
python app.py                 # http://127.0.0.1:5000
```

The Vite dev server proxies `/api` to `http://127.0.0.1:5000`
(override with `VITE_DEV_API_TARGET`).

Production (Linux):

```bash
gunicorn -w 2 -b 0.0.0.0:$PORT app:app
```

## Configuration

| Variable | Default | Role |
|----------|---------|------|
| `SPOVIO_DATA_DIR` | `backend/data` | Folder holding one sub-folder per match |
| `SPOVIO_UPLOAD_TOKEN` | *(unset)* | Upload and cache invalidation require `Authorization: Bearer <token>`. Without it they answer `503` (`upload_token_not_configured`), except under `python app.py` (dev server) or with `SPOVIO_ALLOW_OPEN_UPLOADS`. **Set it in production.** |
| `SPOVIO_ALLOW_OPEN_UPLOADS` | *(unset)* | `1`/`true`/`yes`: accept uploads without a token when none is set (tests, local gunicorn) |
| `SPOVIO_MAX_UPLOAD_MB` | `200` | Maximum upload request size |
| `SPOVIO_CACHE_SIZE` | `16` | Computed matches kept in memory (LRU) |
| `SPOVIO_CORS_ORIGINS` | *(none)* | Extra allowed origins, comma-separated (localhost:8080/5173 are always allowed) |

## Data

Each match lives in `<SPOVIO_DATA_DIR>/<match_id>/`. Match ids are limited to
letters, digits, `-` and `_` (64 characters max). `backend/data/` is not
versioned: no demo match is shipped with the repository, upload one first.

Each file's type is detected by its exact name, then by name rules (trailing
copy numbers such as `hits_events (8).csv` are fine), then by its columns.

| File | Required | Content |
|------|----------|---------|
| `players_frames.csv` | yes | Player position and speed per frame |
| `hits_events.csv` | yes | Hits (and, in the legacy format, bounces / walls / net) |
| `all_events.csv` | | Bounces, walls, net crossings, ball out |
| `ball3d_xyz.csv` | | Ball 3D coordinates per frame |
| `rallies_selected.csv` | | Rally segments |
| `players_heatmap_cells.csv` | | Pre-computed heatmap grid |
| `hits_rich.csv`, `net_passes.csv`, `player_hand.csv`, `players_stats.csv`, `serves_selected.csv`, `serves_all.csv` | | Optional enriched metrics |

## API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/analytics/match/<id>` | Full computed analytics |
| `GET` | `/api/videos/<id>` | Match metadata (title, court, date, players) |
| `POST` | `/api/match/upload` | Upload the CSV files of a match (token) |
| `POST` | `/api/match/<id>/invalidate` | Drop the cached result, in every process (token) |
| `GET` | `/api/matches` | List available matches |
| `GET` | `/api/health` | Health check |

### Upload

```bash
curl -X POST http://127.0.0.1:5000/api/match/upload \
  -H "Authorization: Bearer $SPOVIO_UPLOAD_TOKEN" \
  -F "match_id=my-match" \
  -F "files=@players_frames.csv" \
  -F "files=@hits_events.csv" \
  -F "files=@all_events.csv"
```

- `match_id` is optional (generated when empty).
- An existing match returns `409` (`code: "match_exists"`); send `overwrite=1`
  to replace its files.
- The response lists `files_saved`, `files_rejected`, the `detected` file per
  CSV type, `missing_required`, the computation `status` and `stored`.
- The files are first saved and computed in a staging folder. Only a
  successful computation replaces the match (`stored: true`); otherwise the
  previous match, or no match, is left as it was.
- The cache keys each result on the match files (name, size, modification
  time), so every gunicorn worker sees a replaced or invalidated match.

## Metric conventions

- Court 10 m × 20 m, net at y = 10; team A (J1, J2) starts in y < 10, team B (J3, J4) in y > 10.
  Teams change ends during a match, so for point outcomes a hitter's "own half"
  is read from the tracked position at each hit (`EventSeq.set_hitter_halves`).
  Every zone reads the distance to the net, so it does not depend on the end
  either: net < 3 m, mid-court 3–6 m, back ≥ 6 m (`NET_ZONE_M`, `BACK_ZONE_M`).
  The same thresholds serve the attack/defence zones, the player role, the hit
  zone, the formation, the net approaches and serve + 1.
- Every point outcome comes from one place (`spovio_metrics/rallies.py`,
  `compute_rally_outcomes`): the last in-rally hit decides it. A ball into the
  net, onto the hitter's own side, directly into the opponents' glass or out
  is a fault (opponents win); otherwise the hitter's team wins.
  Contribution and match stats therefore always agree. Overlapping rally
  segments never share a hit, so a point is never counted twice.
- The AI misses some bounces, glass hits and hits, so `events.judge_shot`
  flags calls that rest on a doubtful detection (`sure` / `doubt`): a bounce
  right at the net or the opponents' glass (still a bounce, not a fault), a
  ball that came back over the net with no hit seen (the opponents win: their
  return was missed), a predicted or floor-level glass hit, nothing recorded.
  Uncertain points count in the score but are credited to no player (winners,
  errors, aces, double faults); `point_confidence` gives their number and
  reasons.
- Every serve detected by the AI pipeline opens a match point: its "warm-up"
  label (`phase` column of the serve CSVs) is not used, as it proved
  unreliable (matches cut from their first minutes) while serve detection is
  trusted. Point-based metrics (contribution, serves/returns, match stats)
  use those rallies; physical metrics (distance, intensity, fatigue) use the
  whole video.
- Hit-based metrics (shot counts, shot status, faults, possession, effort)
  count the shots of the match points, the same shots the score uses. Each
  shot's status (`shots.shot_calls`) follows the points rule: the last shot of
  a point gets the call that decided it, earlier shots were in play, a doubtful
  call is "incertain". A player's faults are therefore exactly the points lost
  on his errors in the contribution. When the AI's own rally goes on after the
  point cut (net touch, ball out, double bounce), its hits are counted too, in
  play, if at least 3 follow each other by alternating teams within 3 s
  (`rallies.played_on_hits`); ball pickups are not. They do not change the score.
- A missed 1st serve the AI recorded as a rally is not a point
  (`rallies.split_first_serve_faults`): the rally's only hit is the serve and
  the same player serves again next, from the same side, within 15 s (after a
  point the server changes side). Its shot is a sure fault ("faute_service"
  when the kind of fault was not seen) and the next rally is a 2nd serve.
- Serve and return counts are built from the rally outcomes, so the serves of
  the two partners add up to the team's serve points.
- Effective time is the ball in play: each rally from its serve to 2 s after
  its last hit. The max speed and the sprints (detection, distance and max
  speed) use the same speed, smoothed over 5 frames: a one-frame tracking jump
  is not a sprint, and a one-frame dip does not cut a real one in two.
- Values about the court are read as the player sees it, whichever end he is
  at: coverage folds his positions into his own half, and the shot direction
  (drive / centre / backhand side) mirrors x for a hitter in the far half. The
  landing dots stay where the ball landed.
- Left and right: a player in the low half (y < 10) facing the net has his
  right on the small x side; in the high half, on the large x side
  (`RIGHT_IS_LOW_X_IN_LOW_HALF`). Checked on the videos and on the 1st serve
  of each game, always served from the right (33 of 33 on LIONSadokAttia1).
  The shot direction "to the right" (`drive_side_pct`) follows it, and the
  app's court drawings show the player's half seen from behind him, so the
  right-side player is drawn on the right.
- The targeting score only counts balls landing in the opponents' half.
- The Team tab's sprints are the Intensity tab's sprints. The effort split is
  the mean of the shares of shots, distance and sprints. A share of no shots or
  no distance is left out. The sprint share always counts, pulled towards 50/50
  by `EFFORT_SPRINT_PRIOR` sprints added to each partner: no sprint is 50/50,
  1 sprint vs 0 is no real imbalance, and one more sprint never lowers a
  player's share. The displayed sprint shares stay the real counts.
- `compute_all(...)["points"]` lists each point as the score counts it;
  `ground_truth/` compares it with a score annotated from the video.
- A player speed above 30 km/h or a ball speed above 180 km/h is a tracking
  error: it is read as missing (`PLAYER_SPEED_MAX_KMH`, `BALL_SPEED_MAX_KMH`).
  A value that could not be measured is sent as `null`, never as 0 or 50/50.
  A hit the ball track lost (no X/Y) is placed at the hitter.
- Displayed shares use largest-remainder rounding, so they sum to 100.
- Surface covered: the player's own half (positions folded as for coverage) is
  cut into fixed 0.5 m cells (`SURFACE_CELL_M`); a cell counts when the player
  spent at least 0.5 s in it (`SURFACE_MIN_S`). The value is covered cells over
  all cells of the half, so it never exceeds 100 % and does not depend on the
  heatmap CSV.
- Heatmap replay (`position.heatmap_replay`): the same folded positions and
  0.5 m grid, with the seconds spent in each cell for each of
  `HEAT_REPLAY_BINS` equal slices of the video. The app sums the slices up to
  a moment to draw the heatmap at that moment; the still heatmap is the whole
  match. Each landing dot carries the time of its hit (`t_s`).
- Missing player speeds are left out of the intensity, the load and the
  intensity time shares; they are never read as a stop. The load is a rate:
  sum of speed changes per minute of measured play.
- A bounce outside a line by less than `WALL_MARGIN_M` is a doubtful out
  (`bounce_at_line`): the score keeps it, no player is credited.
- A return whose height over the net was not measured gets no return type
  (it is not counted as flat); a missing mean height is `null`.
- `serve_player` may be written `J3`, `3` or `3.0`.
- Match without sound (`spovio_metrics/nosound.py`): the AI needs the hit
  sound to validate a hit, so when no candidate has a sound and none is a
  hit, the hits are the candidates it rejected for the sound alone (ball and
  swing seen), one per stroke (same player within 15 frames, best score).
  `hits_source` is then `"no_sound"` (not shown in the app). On a match
  with sound, this rule finds about 87 % of the AI's hits and gives the same
  winner on 93 % of the points. A match whose sound was heard but with no hit
  is left without hits.

## Code layout

- `app.py` — Flask routes, upload, cache, security
- `spovio_metrics/` — metric engine
  - `pipeline.py` — `compute_all`, the entry point
  - `loader.py` — CSV detection and loading
  - `events.py` — unified event sequence, shot classification
  - `rallies.py` — match-phase filter, rally outcomes, 2nd serve detection
  - `position.py`, `intensity.py`, `shots.py`, `team.py`, `points.py`,
    `cross.py`, `enriched.py`, `summary.py` — one module per analytics section
- `compute.py` — backward-compatible re-export of `spovio_metrics`

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest -q
python -m pyflakes app.py compute.py spovio_metrics tests
```

The tests use a small synthetic match with known outcomes (`tests/conftest.py`).
