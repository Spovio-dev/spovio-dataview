"""Hits of a match whose sound the AI could not analyse.

The AI validates a hit candidate on three clues: the ball changed, the
player swung, and a hit sound.  When the audio is missing for the whole
match (no candidate has a sound), it validates nothing and the match has no
hit, so no point.  In that case only, the hits are taken from the
candidates the AI rejected for the missing sound alone (ball and swing
seen), one per stroke.  These hits are less sure: on a match with sound,
dropping the sound this way kept about 87 % of the AI's hits, and about
82 % of the hits kept were AI hits (see ``tests/test_nosound.py``).
"""

from __future__ import annotations

import re

import pandas as pd

# A candidate of a player this close (frames) to his previous one is the same
# stroke: the best scored is kept
SAME_STROKE_FRAMES = 15

AI_HIT_KINDS = ("hit", "hit_unconfirmed")
# Candidate sources that do not come from the sound
NON_SOUND_SOURCES = ("proximity", "serve")

_MISSING = re.compile(r"^missing:\s*([^()]*)")


def sound_was_missing(cands: pd.DataFrame) -> bool:
    """True when the AI validated no hit and heard no candidate at all."""
    if cands is None or cands.empty or "kind" not in cands.columns:
        return False
    if cands["kind"].isin(AI_HIT_KINDS).any():
        return False
    if "sound_t" not in cands.columns:
        return False
    return pd.to_numeric(cands["sound_t"], errors="coerce").isna().all()


def _only_sound_missing(why) -> bool:
    """The AI's reason lists the sound as the only missing clue."""
    m = _MISSING.match(str(why or ""))
    if not m:
        return False
    missing = {part.strip() for part in m.group(1).split(",") if part.strip()}
    return missing == {"sound"}


def hits_without_sound(cands: pd.DataFrame) -> pd.DataFrame:
    """Hits chosen among the candidates when the sound was missing.

    Kept: candidates from the ball / pose (not the sound) whose only missing
    clue is the sound; for each player, candidates closer than
    ``SAME_STROKE_FRAMES`` are one stroke (best ``score`` kept).  They get
    ``kind = "hit"`` and ``confidence = "no_sound"``.
    """
    pool = cands[
        cands.get("src", pd.Series("proximity", index=cands.index)).isin(NON_SOUND_SOURCES)
        & cands["why"].map(_only_sound_missing)
    ].copy()
    pool["frame"] = pd.to_numeric(pool["frame"], errors="coerce")
    pool = pool.dropna(subset=["frame"]).sort_values("frame", kind="stable")
    score = pd.to_numeric(pool.get("score", pd.Series(0.0, index=pool.index)), errors="coerce").fillna(0.0)

    kept: list[int] = []
    last: dict = {}  # player -> index of his last kept candidate
    for idx in pool.index:
        player = pool.at[idx, "player"]
        prev = last.get(player)
        if prev is not None and pool.at[idx, "frame"] - pool.at[prev, "frame"] <= SAME_STROKE_FRAMES:
            if score[idx] > score[prev]:
                kept[kept.index(prev)] = idx
                last[player] = idx
            continue
        kept.append(idx)
        last[player] = idx
    out = pool.loc[kept].copy()
    out["kind"] = "hit"
    out["confidence"] = "no_sound"
    return out
