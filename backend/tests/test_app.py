"""Flask API: input validation, upload protection, error handling."""

from __future__ import annotations

import importlib
import io
import json
from pathlib import Path

import pytest


@pytest.fixture
def app_module(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("SPOVIO_DATA_DIR", str(tmp_path / "store"))
    monkeypatch.delenv("SPOVIO_UPLOAD_TOKEN", raising=False)
    # Outside the dev server uploads need a token; most tests run open
    monkeypatch.setenv("SPOVIO_ALLOW_OPEN_UPLOADS", "1")
    import app as app_mod

    return importlib.reload(app_mod)


@pytest.fixture
def client(app_module):
    return app_module.app.test_client()


def _files(match_dir: Path) -> dict:
    """Multipart payload with the synthetic match CSVs under their own names."""
    return {
        f"file{i}": (io.BytesIO(p.read_bytes()), p.name)
        for i, p in enumerate(sorted(match_dir.glob("*.csv")))
    }


@pytest.mark.parametrize("bad", ["..", ".", "", "a/b", "a\\b", "-x", "x" * 65, "con fig", "é"])
def test_match_dir_rejects_anything_but_a_plain_name(app_module, bad):
    with pytest.raises(app_module.InvalidMatchId):
        app_module._get_match_dir(bad)


def test_upload_rejects_path_traversal(client, match_dir):
    res = client.post("/api/match/upload", data={"match_id": "..", **_files(match_dir)})
    assert res.status_code == 400
    assert res.get_json()["code"] == "invalid_match_id"


def test_upload_then_read_analytics(client, match_dir):
    res = client.post("/api/match/upload", data={"match_id": "m1", **_files(match_dir)})
    body = res.get_json()
    assert res.status_code == 200, body
    assert body["status"] == "ok"
    assert body["players_detected"] == 4
    assert body["detected"]["hits_events"] == "hits_events_3.csv"
    assert body["missing_required"] == []

    res = client.get("/api/analytics/match/m1")
    assert res.status_code == 200
    json.loads(res.data)  # strict JSON: no NaN / Infinity
    assert res.get_json()["analytics"]["match_stats"]["B"]["points_won"] == 3


def test_upload_does_not_overwrite_without_consent(client, match_dir):
    assert client.post("/api/match/upload", data={"match_id": "m2", **_files(match_dir)}).status_code == 200
    res = client.post("/api/match/upload", data={"match_id": "m2", **_files(match_dir)})
    assert res.status_code == 409
    assert res.get_json()["code"] == "match_exists"
    res = client.post("/api/match/upload", data={"match_id": "m2", "overwrite": "1", **_files(match_dir)})
    assert res.status_code == 200


def test_upload_without_id_never_targets_the_demo_match(client, match_dir):
    res = client.post("/api/match/upload", data=_files(match_dir))
    assert res.status_code == 200
    assert res.get_json()["match_id"].startswith("match-")


def test_upload_reports_missing_required_files(client, match_dir):
    only_rallies = {"f": (io.BytesIO((match_dir / "rallies_selected.csv").read_bytes()), "rallies_selected.csv")}
    body = client.post("/api/match/upload", data={"match_id": "m3", **only_rallies}).get_json()
    assert body["missing_required"] == ["players_frames", "hits_events"]
    assert body["status"].startswith("error")


def test_non_csv_files_are_rejected(client):
    res = client.post("/api/match/upload", data={"match_id": "m4", "f": (io.BytesIO(b"x"), "evil.py")})
    assert res.status_code == 400
    assert res.get_json()["files_rejected"] == ["evil.py"]


def test_upload_token(client, match_dir, monkeypatch):
    monkeypatch.setenv("SPOVIO_UPLOAD_TOKEN", "s3cret")
    res = client.post("/api/match/upload", data={"match_id": "m5", **_files(match_dir)})
    assert res.status_code == 401
    res = client.post(
        "/api/match/upload",
        data={"match_id": "m5", **_files(match_dir)},
        headers={"Authorization": "Bearer wrong"},
    )
    assert res.status_code == 401
    res = client.post(
        "/api/match/upload",
        data={"match_id": "m5", **_files(match_dir)},
        headers={"Authorization": "Bearer s3cret"},
    )
    assert res.status_code == 200
    assert client.post("/api/match/m5/invalidate").status_code == 401


def test_upload_size_limit(app_module, client, match_dir):
    app_module.app.config["MAX_CONTENT_LENGTH"] = 1024
    res = client.post("/api/match/upload", data={"match_id": "m6", **_files(match_dir)})
    assert res.status_code == 413
    assert "error" in res.get_json()


def test_unknown_match_is_404(client):
    assert client.get("/api/analytics/match/nope").status_code == 404


def test_errors_do_not_leak_internals(client, app_module, monkeypatch):
    (app_module.DATA_DIR / "broken").mkdir()
    (app_module.DATA_DIR / "broken" / "players_frames.csv").write_text("frame\n1\n")

    res = client.get("/api/analytics/match/broken")
    assert res.status_code == 500
    assert "Traceback" not in res.get_data(as_text=True)
    assert "KeyError" not in res.get_data(as_text=True)


def test_health_does_not_expose_paths(client, app_module):
    body = client.get("/api/health").get_json()
    assert body["status"] == "ok"
    assert str(app_module.DATA_DIR) not in json.dumps(body)


def test_cache_is_bounded(app_module):
    for i in range(app_module.CACHE_SIZE + 5):
        app_module._cache_put(f"m{i}", {"analytics": {}})
    assert len(app_module._cache) == app_module.CACHE_SIZE


def test_failed_overwrite_keeps_the_previous_match(client, match_dir):
    """An upload that fails (missing files) never deletes the match there."""
    assert client.post("/api/match/upload", data={"match_id": "m6", **_files(match_dir)}).get_json()["stored"]
    only_rallies = {"f": (io.BytesIO((match_dir / "rallies_selected.csv").read_bytes()), "rallies_selected.csv")}
    body = client.post("/api/match/upload", data={"match_id": "m6", "overwrite": "1", **only_rallies}).get_json()
    assert body["status"].startswith("error") and body["stored"] is False
    res = client.get("/api/analytics/match/m6")
    assert res.status_code == 200
    assert res.get_json()["analytics"]["match_stats"]["B"]["points_won"] == 3
    # counter-test: a valid overwrite does replace it
    body = client.post("/api/match/upload", data={"match_id": "m6", "overwrite": "1", **_files(match_dir)}).get_json()
    assert body["status"] == "ok" and body["stored"] is True


def test_failed_new_upload_stores_nothing(client, app_module, match_dir):
    only_rallies = {"f": (io.BytesIO((match_dir / "rallies_selected.csv").read_bytes()), "rallies_selected.csv")}
    client.post("/api/match/upload", data={"match_id": "m7", **only_rallies})
    assert client.get("/api/analytics/match/m7").status_code == 404
    leftovers = [p.name for p in app_module.DATA_DIR.iterdir() if p.name.startswith(".upload-")]
    assert leftovers == []


def test_uploads_need_a_token_outside_the_dev_server(app_module, client, match_dir, monkeypatch):
    monkeypatch.delenv("SPOVIO_ALLOW_OPEN_UPLOADS")
    res = client.post("/api/match/upload", data={"match_id": "m8", **_files(match_dir)})
    assert res.status_code == 503
    assert res.get_json()["code"] == "upload_token_not_configured"
    # counter-test: the development server stays open
    monkeypatch.setattr(app_module, "DEV_SERVER", True)
    assert client.post("/api/match/upload", data={"match_id": "m8", **_files(match_dir)}).status_code == 200


def test_cache_follows_the_files_across_processes(app_module, client, match_dir):
    """Another worker replacing the files (or /invalidate) is seen by this one."""
    import os
    import time

    client.post("/api/match/upload", data={"match_id": "m9", **_files(match_dir)})
    first = app_module._compute_match("m9")
    assert app_module._compute_match("m9") is first  # same files: cached
    csv = app_module.DATA_DIR / "m9" / "players_frames.csv"
    later = time.time() + 5
    os.utime(csv, (later, later))  # what an upload by another process does
    assert app_module._compute_match("m9") is not first
    second = app_module._compute_match("m9")
    client.post("/api/match/m9/invalidate")
    app_module._cache_put("m9", second, app_module._fingerprint(app_module.DATA_DIR / "m9"))
    assert app_module._compute_match("m9") is second  # counter-test: unchanged files stay cached
