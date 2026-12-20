"""
SPOVIO Backend — Flask API serving padel match analytics.

Reads CSV files produced by the IA pipeline, computes all metrics,
and serves them to the React frontend.

Usage:
    python app.py                     # dev mode, port 5000
    python app.py --port 5001         # custom port
"""

from __future__ import annotations

import math
import os
import stat
import traceback
from pathlib import Path

import numpy as np
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.utils import secure_filename

from compute import compute_all, load_csvs

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": [
    "http://localhost:8080", "http://127.0.0.1:8080",
    "http://localhost:5173", "http://127.0.0.1:5173",
]}})


def _sanitize(obj):
    """Recursively convert numpy types to Python native for JSON serialization."""
    if isinstance(obj, dict):
        return {k: _sanitize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        v = float(obj)
        return v if math.isfinite(v) else None
    if isinstance(obj, np.ndarray):
        return _sanitize(obj.tolist())
    if isinstance(obj, np.bool_):
        return bool(obj)
    return obj

# Cache for computed results (match_id -> dict)
_cache: dict[str, dict] = {}

# Expected CSV file prefixes
CSV_NAMES = [
    "players_frames",
    "hits_events",
    "ball3d_xyz",
    "all_events",
    "rallies_selected",
    "players_heatmap_cells",
    "hits_rich",
    "net_passes",
    "player_hand",
    "players_stats",
    "serves_selected",
]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_match_dir(match_id: str) -> Path:
    """Return path to match data directory, sanitizing the id."""
    safe = "".join(c for c in match_id if c.isalnum() or c in "-_.")
    return DATA_DIR / safe


def _compute_match(match_id: str) -> dict:
    """Load CSVs and compute analytics for a match. Uses cache."""
    if match_id in _cache:
        return _cache[match_id]

    match_dir = _get_match_dir(match_id)
    if not match_dir.exists():
        return None

    csvs = load_csvs(str(match_dir))
    result = compute_all(csvs)

    # Stamp match_id
    result["analytics"]["match_id"] = match_id

    # Load optional meta.json for venue/date/court
    import json
    from datetime import datetime
    meta_path = match_dir / "meta.json"
    if meta_path.exists():
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
        for key in ("date", "venue", "court"):
            if key in meta:
                result["analytics"][key] = meta[key]

    # If date still empty, derive from CSV file modification time
    if not result["analytics"].get("date"):
        csv_file = match_dir / "players_frames.csv"
        if csv_file.exists():
            mtime = csv_file.stat().st_mtime
            result["analytics"]["date"] = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d")

    result = _sanitize(result)
    _cache[match_id] = result
    return result


def _invalidate_cache(match_id: str):
    _cache.pop(match_id, None)


# ---------------------------------------------------------------------------
# API endpoints
# ---------------------------------------------------------------------------

@app.route("/api/analytics/match/<match_id>", methods=["GET"])
def get_match_analytics(match_id: str):
    """
    GET /api/analytics/match/<match_id>

    Returns ALL computed analytics for the match, structured by tab.
    This is the main endpoint consumed by the React frontend.
    """
    try:
        result = _compute_match(match_id)
        if result is None:
            return jsonify({"error": f"Match '{match_id}' not found"}), 404
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route("/api/videos/<match_id>", methods=["GET"])
def get_video(match_id: str):
    """
    GET /api/videos/<match_id>

    Returns video metadata for the match.
    The frontend calls this to get title, court, date, etc.
    """
    try:
        result = _compute_match(match_id)
        if result is None:
            return jsonify({"error": "Not found"}), 404

        analytics = result.get("analytics", {})
        players_data = result.get("players", [])

        match_players = []
        for p in players_data:
            match_players.append({
                "player_slot": p["player_slot"],
                "player_name": p["player_name"],
            })

        date = analytics.get("date", "")
        venue = analytics.get("venue", "")
        court = analytics.get("court", "")
        parts = [p for p in [date, venue, court] if p]
        title = " / ".join(parts) if parts else match_id

        return jsonify({
            "id": match_id,
            "title": title,
            "court_name": court or match_id,
            "venue": venue,
            "date": date,
            "recorded_at": analytics.get("date", ""),
            "duration_seconds": analytics.get("duration_s", 0),
            "duration": analytics.get("duration_s", 0),
            "sport": "padel",
            "status": "analyzed",
            "match_players": match_players,
            "video_url": None,
            "thumbnail_url": None,
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route("/api/match/upload", methods=["POST"])
def upload_match():
    """
    POST /api/match/upload

    Upload CSV files for a new match.
    Expects multipart form data with:
      - match_id: string (optional, defaults to 'demo-match')
      - files: 1-6 CSV files

    Files are saved to backend/data/<match_id>/
    """
    try:
        match_id = request.form.get("match_id", "demo-match")
        match_dir = _get_match_dir(match_id)
        match_dir.mkdir(parents=True, exist_ok=True)

        saved = []
        for key in request.files:
            f = request.files[key]
            # Use the form key as canonical name if it matches a known CSV
            if key in CSV_NAMES:
                save_name = f"{key}.csv"
            else:
                save_name = secure_filename(f.filename or "")
            if save_name and save_name.endswith(".csv"):
                dest = match_dir / save_name
                if dest.exists():
                    dest.chmod(stat.S_IWRITE | stat.S_IREAD)
                    dest.unlink()
                f.save(str(dest))
                saved.append(save_name)

        _invalidate_cache(match_id)

        try:
            result = _compute_match(match_id)
            status = "ok"
            player_count = len(result.get("players", [])) if result else 0
        except Exception as e:
            status = f"warning: {e}"
            player_count = 0

        return jsonify({
            "match_id": match_id,
            "files_saved": saved,
            "status": status,
            "players_detected": player_count,
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route("/api/match/<match_id>/invalidate", methods=["POST"])
def invalidate_match(match_id: str):
    """Force recomputation of a match."""
    _invalidate_cache(match_id)
    return jsonify({"status": "cache invalidated", "match_id": match_id})


@app.route("/api/matches", methods=["GET"])
def list_matches():
    """List all available matches."""
    matches = []
    if DATA_DIR.exists():
        for d in sorted(DATA_DIR.iterdir()):
            if d.is_dir():
                csv_count = len(list(d.glob("*.csv")))
                matches.append({
                    "match_id": d.name,
                    "csv_count": csv_count,
                    "computed": d.name in _cache,
                })
    return jsonify({"matches": matches})


@app.route("/api/analytics/player/evolution", methods=["GET"])
def get_player_evolution():
    """
    GET /api/analytics/player/evolution

    Returns progression data across matches (placeholder — no historical data yet).
    """
    return jsonify({"data": {"evolution": None, "message": "Historical data not available yet"}})


# ---------------------------------------------------------------------------
# Health / debug
# ---------------------------------------------------------------------------

@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "data_dir": str(DATA_DIR),
        "matches": len(list(DATA_DIR.iterdir())) if DATA_DIR.exists() else 0,
    })


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="SPOVIO Backend")
    parser.add_argument("--port", type=int, default=5000)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--debug", action="store_true", default=False)
    args = parser.parse_args()

    print(f"SPOVIO Backend starting on http://{args.host}:{args.port}")
    print(f"Data directory: {DATA_DIR}")
    print(f"Matches available: {[d.name for d in DATA_DIR.iterdir() if d.is_dir()]}")
    print()
    print("Endpoints:")
    print(f"  GET  /api/analytics/match/<id>  — full analytics")
    print(f"  GET  /api/videos/<id>           — video metadata")
    print(f"  POST /api/match/upload           — upload CSVs")
    print(f"  GET  /api/matches                — list matches")
    print(f"  GET  /api/health                 — health check")
    print()

    app.run(host=args.host, port=args.port, debug=args.debug)
