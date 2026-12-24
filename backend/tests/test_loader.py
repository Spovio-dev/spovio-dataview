"""CSV detection: filename rules, column signatures, robustness."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from spovio_metrics import detect_csv_files, load_csvs


def test_detects_canonical_and_numbered_names(match_dir: Path):
    found = detect_csv_files(str(match_dir))
    assert Path(found["players_frames"]).name == "players_frames.csv"
    assert Path(found["hits_events"]).name == "hits_events (3).csv"
    assert Path(found["rallies_selected"]).name == "rallies_selected.csv"
    assert found["ball3d_xyz"] is None


def test_detects_misnamed_file_by_columns(tmp_path: Path):
    pd.DataFrame({"X_m": [1.0], "Y_m": [2.0], "Z_m": [1.5], "frame": [3]}).to_csv(
        tmp_path / "export_42.csv", index=False
    )
    assert Path(detect_csv_files(str(tmp_path))["ball3d_xyz"]).name == "export_42.csv"


def test_a_file_is_used_for_one_type_only(tmp_path: Path):
    # Matches the hits_rich filename rule and must not also fill another type
    pd.DataFrame({"frame": [1], "player": [1], "kind": ["hit"]}).to_csv(
        tmp_path / "hits_rich.csv", index=False
    )
    found = detect_csv_files(str(tmp_path))
    assert [k for k, v in found.items() if v] == ["hits_rich"]


def test_unreadable_csv_is_skipped(match_dir: Path):
    (match_dir / "ball3d_xyz.csv").write_bytes(b"\x00\xff\x00 not,a\n\"csv")
    csvs = load_csvs(str(match_dir))  # must not raise
    assert csvs["players_frames"] is not None
    assert csvs["hits_events"] is not None
