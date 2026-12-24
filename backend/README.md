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
| `SPOVIO_UPLOAD_TOKEN` | *(unset)* | When set, upload and cache invalidation require `Authorization: Bearer <token>`. **Set it in production.** |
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
| `POST` | `/api/match/upload` | Upload the CSV files of a match (token if configured) |
| `POST` | `/api/match/<id>/invalidate` | Drop the cached result (token if configured) |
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
  CSV type, `missing_required` and the computation `status`.

## Metric conventions

- Court 10 m × 20 m, net at y = 10; team A (J1, J2) starts in y < 10, team B (J3, J4) in y > 10.
  Teams change ends during a match, so for point outcomes a hitter's "own half"
  is read from the tracked position at each hit (`EventSeq.set_hitter_halves`).
  The position timeline reads the distance to the net, so it does not depend
  on the end either. Other position metrics (attack/defence zones, formation,
  hit zone, serve + 1) still assume the starting halves.
- Every point outcome comes from one place (`spovio_metrics/rallies.py`,
  `compute_rally_outcomes`): the last in-rally hit decides it. A ball into the
  net, onto the hitter's own side, directly into the opponents' glass or out
  is a fault (opponents win); otherwise the hitter's team wins.
  Contribution and match stats therefore always agree.
- The AI misses some bounces, glass hits and hits, so `events.judge_shot`
  flags calls that rest on a doubtful detection (`sure` / `doubt`): a bounce
  right at the net or the opponents' glass (still a bounce, not a fault), a
  ball that came back over the net with no hit seen (the opponents win: their
  return was missed), a predicted or floor-level glass hit, nothing recorded.
  Uncertain points count in the score but are credited to no player (winners,
  errors, aces, double faults); `point_confidence` gives their number and
  reasons.
- Point-based metrics (contribution, serves/returns, match stats) use match
  rallies only (warm-up excluded); physical metrics (distance, intensity,
  effective time, fatigue) use every rally.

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
