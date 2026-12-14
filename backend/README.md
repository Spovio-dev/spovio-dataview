# SPOVIO Backend — Padel Match Analytics API

Flask backend that processes CSV files from the SPOVIO IA pipeline and serves computed metrics to the React frontend.

## Setup

```bash
cd backend
pip install -r requirements.txt
python app.py
```

The server starts on `http://127.0.0.1:5000`. The Vite frontend proxy is already configured to forward `/api` calls here.

## Data

Place CSV files in `backend/data/<match_id>/`. A demo match is included at `data/demo-match/`.

Required CSV files (names can include trailing numbers like `hits_events (8).csv`):

| File | Description |
|------|-------------|
| `players_frames.csv` | Player position + speed per frame |
| `hits_events.csv` | All events: hits, bounces, net crossings, walls |
| `ball3d_xyz.csv` | Ball 3D coordinates per frame |
| `all_events.csv` | Simplified event list |
| `rallies_selected.csv` | Rally segments with timing |
| `players_heatmap_cells.csv` | Pre-computed heatmap grid |

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/analytics/match/<id>` | Full computed analytics (all 5 tabs) |
| `GET` | `/api/videos/<id>` | Video/match metadata |
| `POST` | `/api/match/upload` | Upload CSV files for a new match |
| `GET` | `/api/matches` | List available matches |
| `GET` | `/api/health` | Health check |

## Upload CSVs via curl

```bash
curl -X POST http://localhost:5000/api/match/upload \
  -F "match_id=my-match" \
  -F "file1=@players_frames.csv" \
  -F "file2=@hits_events.csv" \
  -F "file3=@ball3d_xyz.csv" \
  -F "file4=@all_events.csv" \
  -F "file5=@rallies_selected.csv" \
  -F "file6=@players_heatmap_cells.csv"
```

## Architecture

- `app.py` — Flask routes and API layer
- `compute.py` — All metric computations (position, intensity, shots, team, summary)
- `data/` — Match CSV storage

The backend computes all metrics on first request and caches them in memory. Use `POST /api/match/<id>/invalidate` to force recomputation.
