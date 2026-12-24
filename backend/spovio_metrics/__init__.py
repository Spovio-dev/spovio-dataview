"""SPOVIO — padel match analytics engine.

Reads the CSV files produced by the IA pipeline and returns fully computed
metrics for every UI tab.

Modules:
    loader     CSV discovery and loading
    events     event table views, shot classification
    rallies    rally outcomes (who won each point) — shared by every point metric
    position, intensity, shots, team, points, cross, enriched, summary
               one module per group of metrics
    pipeline   compute_all, which prepares the data once and runs everything
"""

from .loader import detect_csv_files, load_csvs
from .pipeline import compute_all

__all__ = ["compute_all", "detect_csv_files", "load_csvs"]
