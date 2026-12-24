"""Backward-compatible entry point: the engine now lives in the spovio_metrics package."""

from spovio_metrics import compute_all, detect_csv_files, load_csvs

__all__ = ["compute_all", "detect_csv_files", "load_csvs"]
