"""
SPOVIO Backend — Flask API serving padel match analytics.

Reads CSV files produced by the IA pipeline, computes all metrics,
and serves them to the React frontend.

Usage:
    python app.py                     # dev mode, port 5000
    python app.py --port 5001         # custom port
    gunicorn -w 2 -b 0.0.0.0:$PORT app:app   # production

Environment variables:
    SPOVIO_DATA_DIR        where match folders live (default: backend/data)
    SPOVIO_UPLOAD_TOKEN    uploads and cache invalidation require
                           "Authorization: Bearer <token>".  Mandatory outside
                           the development server (python app.py): without it
                           uploads are refused (503)...
    SPOVIO_ALLOW_OPEN_UPLOADS  ...unless this is "1" (uploads open to anyone)
    SPOVIO_MAX_UPLOAD_MB   max request size for uploads (default: 200)
    SPOVIO_CACHE_SIZE      number of computed matches kept in memory (default: 16)
    SPOVIO_CORS_ORIGINS    extra allowed origins, comma-separated
"""

from __future__ import annotations

import hmac
import json
import logging
import math
import os
import re
import shutil
import stat
import tempfile
import threading
import time
from collections import OrderedDict
from datetime import datetime
from pathlib import Path

import numpy as np
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.utils import secure_filename

from spovio_metrics import compute_all, detect_csv_files, load_csvs

logger = logging.getLogger("spovio")

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("SPOVIO_DATA_DIR", BASE_DIR / "data")).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_MB = int(os.environ.get("SPOVIO_MAX_UPLOAD_MB", "200"))
CACHE_SIZE = max(1, int(os.environ.get("SPOVIO_CACHE_SIZE", "16")))

# Match ids become folder names: letters, digits, "-" and "_" only.
MATCH_ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")

# CSV types the pipeline produces; a form field with one of these names is
# saved under that canonical name (curl: -F "players_frames=@file.csv").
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
    "serves_all",
]
REQUIRED_CSV = ("players_frames", "hits_events")

_default_origins = [
    "http://localhost:8080", "http://127.0.0.1:8080",
    "http://localhost:5173", "http://127.0.0.1:5173",
]
_extra_origins = [o.strip() for o in os.environ.get("SPOVIO_CORS_ORIGINS", "").split(",") if o.strip()]

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024
CORS(app, resources={r"/api/*": {"origins": _default_origins + _extra_origins}})


class InvalidMatchId(ValueError):
    pass


def _sanitize(obj):
    """Recursively convert numpy types to Python native for JSON serialization."""
    if isinstance(obj, dict):
        return {k: _sanitize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        v = float(obj)
        return v if math.isfinite(v) else None
    if isinstance(obj, np.ndarray):
        return _sanitize(obj.tolist())
    if isinstance(obj, np.bool_):
        return bool(obj)
    return obj


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_match_dir(match_id: str) -> Path:
    """Folder of a match. Raises InvalidMatchId for anything but a plain name."""
    if not isinstance(match_id, str) or not MATCH_ID_RE.fullmatch(match_id):
        raise InvalidMatchId(match_id)
    path = (DATA_DIR / match_id).resolve()
    if path.parent != DATA_DIR:
        raise InvalidMatchId(match_id)
    return path


def _upload_token() -> str | None:
    return os.environ.get("SPOVIO_UPLOAD_TOKEN") or None


# True only under the development server (python app.py); gunicorn imports
# the module, so a deployed server never runs with open uploads by accident.
DEV_SERVER = False


def _open_uploads_allowed() -> bool:
    return DEV_SERVER or os.environ.get("SPOVIO_ALLOW_OPEN_UPLOADS", "").lower() in ("1", "true", "yes")


def _check_token():
    """None when the request may modify data, else an error response."""
    expected = _upload_token()
    if expected is None:
        if _open_uploads_allowed():
            return None
        return jsonify({
            "error": "Upload désactivé : la clé d'upload (SPOVIO_UPLOAD_TOKEN) n'est pas configurée sur le serveur",
            "code": "upload_token_not_configured",
        }), 503
    header = request.headers.get("Authorization", "")
    supplied = header[7:] if header.startswith("Bearer ") else ""
    if supplied and hmac.compare_digest(supplied.encode(), expected.encode()):
        return None
    return jsonify({"error": "Clé d'upload manquante ou invalide", "code": "unauthorized"}), 401


def _invalid_id_response(match_id: str):
    return jsonify({
        "error": "Identifiant de match invalide (lettres, chiffres, - et _ uniquement, 64 max)",
        "code": "invalid_match_id",
        "match_id": match_id,
    }), 400


# Computed results, most recently used last; bounded so memory stays flat.
# Each entry keeps the fingerprint of the match files it was computed from:
# with several worker processes (gunicorn -w 2) every process sees an upload
# or an invalidation through the files, not only the one that handled it.
_cache: OrderedDict[str, tuple[tuple, dict]] = OrderedDict()
_cache_lock = threading.Lock()
_compute_locks: dict[str, threading.Lock] = {}
# Touched by /invalidate: changes the fingerprint for every process
RECOMPUTE_MARK = ".recompute"


def _fingerprint(match_dir: Path) -> tuple:
    """(name, mtime, size) of the files a match is computed from."""
    try:
        files = sorted(
            p for p in match_dir.iterdir()
            if p.suffix.lower() == ".csv" or p.name in ("meta.json", RECOMPUTE_MARK)
        )
        return tuple((p.name, st.st_mtime_ns, st.st_size) for p in files for st in [p.stat()])
    except FileNotFoundError:
        return ()


def _cache_get(match_id: str, fingerprint: tuple | None = None) -> dict | None:
    """The cached result, None when absent or computed from other files."""
    with _cache_lock:
        entry = _cache.get(match_id)
        if entry is None or (fingerprint is not None and entry[0] != fingerprint):
            return None
        _cache.move_to_end(match_id)
        return entry[1]


def _cache_put(match_id: str, result: dict, fingerprint: tuple = ()) -> None:
    with _cache_lock:
        _cache[match_id] = (fingerprint, result)
        _cache.move_to_end(match_id)
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)


def _invalidate_cache(match_id: str) -> None:
    with _cache_lock:
        _cache.pop(match_id, None)


def _compute_dir(match_id: str, csv_dir: Path, meta_dir: Path) -> dict:
    """Analytics of the CSVs in *csv_dir* (meta.json read from *meta_dir*)."""
    result = compute_all(load_csvs(str(csv_dir)))
    result["analytics"]["match_id"] = match_id

    # Optional meta.json for venue/date/court
    meta_path = meta_dir / "meta.json"
    if meta_path.exists():
        try:
            with open(meta_path, encoding="utf-8") as f:
                meta = json.load(f)
            for key in ("date", "venue", "court"):
                if key in meta:
                    result["analytics"][key] = meta[key]
        except (OSError, ValueError):
            logger.warning("Ignoring unreadable %s", meta_path)

    # If date still empty, derive it from the CSV modification time
    if not result["analytics"].get("date"):
        csv_file = csv_dir / "players_frames.csv"
        if csv_file.exists():
            mtime = csv_file.stat().st_mtime
            result["analytics"]["date"] = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d")

    return _sanitize(result)


def _compute_match(match_id: str) -> dict | None:
    """Load CSVs and compute analytics for a match (cached, one computation at a time per match)."""
    match_dir = _get_match_dir(match_id)
    fingerprint = _fingerprint(match_dir)
    cached = _cache_get(match_id, fingerprint)
    if cached is not None:
        return cached

    with _cache_lock:
        lock = _compute_locks.setdefault(match_id, threading.Lock())
    with lock:
        fingerprint = _fingerprint(match_dir)
        cached = _cache_get(match_id, fingerprint)  # computed by another request meanwhile
        if cached is not None:
            return cached
        if not match_dir.is_dir():
            return None
        result = _compute_dir(match_id, match_dir, match_dir)
        _cache_put(match_id, result, fingerprint)
        return result


def _remove_csvs(match_dir: Path) -> None:
    for old in match_dir.glob("*.csv"):
        old.chmod(stat.S_IWRITE | stat.S_IREAD)  # read-only files on Windows
        old.unlink()


# ---------------------------------------------------------------------------
# API endpoints
# ---------------------------------------------------------------------------

@app.route("/api/analytics/match/<match_id>", methods=["GET"])
def get_match_analytics(match_id: str):
    """Returns ALL computed analytics for the match, structured by tab."""
    try:
        result = _compute_match(match_id)
    except InvalidMatchId:
        return _invalid_id_response(match_id)
    except Exception:
        logger.exception("Analytics computation failed for %s", match_id)
        return jsonify({"error": "Le calcul des statistiques a échoué"}), 500
    if result is None:
        return jsonify({"error": f"Match '{match_id}' introuvable"}), 404
    return jsonify(result)


@app.route("/api/videos/<match_id>", methods=["GET"])
def get_video(match_id: str):
    """Video/match metadata (title, court, date, players)."""
    try:
        result = _compute_match(match_id)
    except InvalidMatchId:
        return _invalid_id_response(match_id)
    except Exception:
        logger.exception("Metadata computation failed for %s", match_id)
        return jsonify({"error": "Le calcul des statistiques a échoué"}), 500
    if result is None:
        return jsonify({"error": "Not found"}), 404

    analytics = result.get("analytics", {})
    match_players = [
        {"player_slot": p["player_slot"], "player_name": p["player_name"]}
        for p in result.get("players", [])
    ]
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


@app.route("/api/match/upload", methods=["POST"])
def upload_match():
    """
    POST /api/match/upload  (multipart/form-data)

      - match_id:  optional, generated when empty
      - overwrite: "1" to replace the CSVs of an existing match
      - files:     the CSV files (any field name; a field named after a CSV
                   type, e.g. "players_frames", saves the file under that name)

    The server detects each file's type (name, then columns) and returns
    what it found.  Requires the upload token when SPOVIO_UPLOAD_TOKEN is set.
    """
    denied = _check_token()
    if denied:
        return denied

    match_id = (request.form.get("match_id") or "").strip() or f"match-{int(time.time() * 1000)}"
    try:
        match_dir = _get_match_dir(match_id)
    except InvalidMatchId:
        return _invalid_id_response(match_id)

    overwrite = request.form.get("overwrite", "").lower() in ("1", "true", "yes")
    exists = match_dir.is_dir() and any(match_dir.glob("*.csv"))
    if exists and not overwrite:
        return jsonify({
            "error": f"Le match '{match_id}' existe déjà",
            "code": "match_exists",
            "match_id": match_id,
        }), 409

    uploads = [(key, f) for key in request.files for f in request.files.getlist(key)]
    accepted, rejected = [], []
    for key, f in uploads:
        if key in CSV_NAMES:
            name = f"{key}.csv"
        else:
            name = secure_filename(f.filename or "")
        if not name.lower().endswith(".csv"):
            rejected.append(f.filename or key)
            continue
        accepted.append((name, f))
    if not accepted:
        return jsonify({"error": "Aucun fichier CSV reçu", "files_rejected": rejected}), 400

    # The new files are checked and computed in a staging folder first: an
    # upload that fails never deletes the match already there.
    staging = Path(tempfile.mkdtemp(prefix=".upload-", dir=DATA_DIR))
    saved: list[str] = []
    status, player_count, stored = "ok", 0, False
    try:
        for name, f in accepted:
            stem, n = name[:-4], 1
            while name in saved:  # two uploads with the same sanitized name
                n += 1
                name = f"{stem}_{n}.csv"
            f.save(str(staging / name))
            saved.append(name)

        detected = {k: (Path(v).name if v else None) for k, v in detect_csv_files(str(staging)).items()}
        missing = [k for k in REQUIRED_CSV if detected.get(k) is None]
        result = None
        if missing:
            status = "error: fichiers requis manquants : " + ", ".join(missing)
        else:
            try:
                result = _compute_dir(match_id, staging, match_dir)
            except ValueError as e:  # our own validation messages are safe to show
                status = f"error: {e}"
            except Exception:
                logger.exception("Computation failed after upload of %s", match_id)
                status = "error: le calcul des statistiques a échoué"

        if result is not None:
            match_dir.mkdir(parents=True, exist_ok=True)
            if exists:
                _remove_csvs(match_dir)  # replace the whole match, no stale files
            for name in saved:
                os.replace(staging / name, match_dir / name)
            _invalidate_cache(match_id)
            _cache_put(match_id, result, _fingerprint(match_dir))
            player_count = len(result.get("players", []))
            stored = True
    finally:
        shutil.rmtree(staging, ignore_errors=True)

    return jsonify({
        "match_id": match_id,
        "files_saved": saved,
        "files_rejected": rejected,
        "detected": detected,
        "missing_required": missing,
        "status": status,
        "players_detected": player_count,
        # False: nothing was stored (an existing match was left as it was)
        "stored": stored,
    })


@app.route("/api/match/<match_id>/invalidate", methods=["POST"])
def invalidate_match(match_id: str):
    """Force recomputation of a match."""
    denied = _check_token()
    if denied:
        return denied
    try:
        match_dir = _get_match_dir(match_id)
    except InvalidMatchId:
        return _invalid_id_response(match_id)
    _invalidate_cache(match_id)
    if match_dir.is_dir():
        (match_dir / RECOMPUTE_MARK).write_text(str(time.time_ns()))  # seen by every process
    return jsonify({"status": "cache invalidated", "match_id": match_id})


@app.route("/api/matches", methods=["GET"])
def list_matches():
    """List all available matches."""
    matches = []
    for d in sorted(DATA_DIR.iterdir()):
        if d.is_dir() and MATCH_ID_RE.fullmatch(d.name):
            matches.append({
                "match_id": d.name,
                "csv_count": len(list(d.glob("*.csv"))),
                "computed": _cache_get(d.name, _fingerprint(d)) is not None,
            })
    return jsonify({"matches": matches})


@app.route("/api/analytics/player/evolution", methods=["GET"])
def get_player_evolution():
    """Progression data across matches (placeholder — no historical data yet)."""
    return jsonify({"data": {"evolution": None, "message": "Historical data not available yet"}})


@app.errorhandler(RequestEntityTooLarge)
def too_large(_e):
    return jsonify({"error": f"Fichiers trop volumineux (maximum {MAX_UPLOAD_MB} Mo)"}), 413


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "matches": sum(1 for d in DATA_DIR.iterdir() if d.is_dir()),
    })


# ---------------------------------------------------------------------------
# Main (development server)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import argparse

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="SPOVIO Backend")
    parser.add_argument("--port", type=int, default=5000)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--debug", action="store_true", default=False)
    args = parser.parse_args()
    DEV_SERVER = True  # local development: uploads may stay open

    print(f"SPOVIO Backend starting on http://{args.host}:{args.port}")
    print(f"Data directory: {DATA_DIR}")
    print(f"Matches available: {[d.name for d in DATA_DIR.iterdir() if d.is_dir()]}")
    print(f"Upload token: {'required' if _upload_token() else 'not set (uploads open)'}")
    print()
    print("Endpoints:")
    print("  GET  /api/analytics/match/<id>  — full analytics")
    print("  GET  /api/videos/<id>           — video metadata")
    print("  POST /api/match/upload           — upload CSVs")
    print("  GET  /api/matches                — list matches")
    print("  GET  /api/health                 — health check")
    print()

    app.run(host=args.host, port=args.port, debug=args.debug)
