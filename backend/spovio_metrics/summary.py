"""Summary tab and radar chart."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from .common import _on_own_side, _opponent, _safe_float
from .constants import BACK_ZONE_M, PLAYER_TEAM, TEAM_PLAYERS
from .events import EventSeq, FrameIndex


def compute_summary(
    position: dict,
    intensity: dict,
    shots: dict,
    serve_returns: dict,
    player: str,
) -> dict:
    # --- best stats ---
    best = []

    # Service regularity — use actual first-serve % from serve_returns
    srv = serve_returns.get("serve", {})
    if srv.get("total", 0) > 0:
        first_pct = srv.get("first_serve_pct", 0)
        qual = "Excellente" if first_pct > 80 else "Bonne base" if first_pct > 60 else "À améliorer"
        best.append({"label": "Régularité au Service", "value": f"{first_pct}%",
                     "qualifier": qual, "subtitle": f"{first_pct}% de premières balles"})
    else:  # receiver for the whole match: nothing to judge
        best.append({"label": "Régularité au Service", "value": "—",
                     "qualifier": "Non mesurée", "subtitle": "Aucun service pendant la phase de match"})

    # Speed — use ball/shot speed, not player movement speed
    speed = shots.get("speed_max_kmh", 0)
    qual = "Explosif" if speed > 100 else "Puissant" if speed > 60 else "Contrôlé" if speed > 30 else "Modéré"
    # Rounded like the Shots tab and the best shots
    best.append({"label": "Vitesse Max Frappe", "value": f"{round(speed)} km/h",
                 "qualifier": qual, "subtitle": "Vitesse maximale de frappe"})

    # Volume
    dist = position.get("distance_km", 0)
    qual = "Très actif" if dist > 3 else "Actif" if dist > 2 else "Modéré"
    best.append({"label": "Volume de Jeu", "value": f"{dist} km",
                 "qualifier": qual, "subtitle": f"{dist} km parcourus"})

    # --- coach advice ---
    strengths, improvements = _coach_tips(position, intensity, shots)

    return {
        "overall_score": position.get("performance_score", 0),
        "best_stats": best,
        "progression": None,
        "coach_advice": {
            "strengths": strengths,
            "improvements": improvements,
            "program_url": None,
        },
        "trend_pct": None,
    }


def _coach_tips(pos: dict, intens: dict, shots: dict) -> tuple[list[str], list[str]]:
    strengths = []
    improvements = []

    # Strengths
    if shots.get("valid_pct", 0) > 75:
        strengths.append(f"Bonne régularité ({shots['valid_pct']}% de balles en jeu)")
    if pos.get("surface_pct", 0) > 65:
        strengths.append("Excellente couverture du terrain")
    center_pct = shots.get("hit_aiming", {}).get("center_pct") or 0
    if center_pct > 40:
        strengths.append(f"Jeu au centre pour sécuriser les échanges ({center_pct}% des frappes)")
    if intens.get("sprints", {}).get("count", 0) > 15:
        strengths.append("Bon engagement physique avec des sprints réguliers")
    if shots.get("speed_max_kmh", 0) > 60:
        strengths.append("Frappes puissantes disponibles en arme")

    # Improvements
    if (pos.get("dist_to_net_m") or 0) >= BACK_ZONE_M:
        improvements.append("Oser monter au filet après avoir lobé les adversaires")
    if intens.get("distribution", {}).get("eleve", 0) < 25:
        improvements.append("Augmenter les phases d'intensité élevée")
    if shots.get("bounce_to_hit_avg_s", 0) > 0.7:
        improvements.append("Préparer la raquette plus tôt sur les balles rapides")
    if pos.get("zones", {}).get("defense_pct", 0) > 40:
        improvements.append("Laisser la balle taper la vitre arrière pour se donner du temps")

    if not strengths:
        strengths.append("Données insuffisantes pour identifier des points forts")
    if not improvements:
        improvements.append("Données insuffisantes pour des axes d'amélioration")

    return strengths[:4], improvements[:4]


def compute_radar(
    pos_data: dict,
    shots_data: dict,
    serve_data: dict,
    targeting_score: float,
) -> dict:
    """Compute 6 radar metrics for a player, each scored 0–100."""

    # 1. Contrôle du service
    srv = serve_data.get("serve", {})
    srv_total = srv.get("total", 0)
    srv_win = srv.get("winners_pct", 0)
    srv_speed = srv.get("avg_speed_kmh", 0)
    if srv_total > 0:
        speed_component = min(srv_speed / 90, 1.0)
        win_component = srv_win / 100
        vol_component = min(srv_total / 15, 1.0)
        service_control = round((speed_component * 40 + win_component * 40 + vol_component * 20), 1)
    else:
        service_control = 0

    # 2. Puissance en attaque
    speed_max = shots_data.get("speed_max_kmh", 0)
    speed_avg = shots_data.get("speed_avg_kmh", 0)
    by_type = shots_data.get("by_type") or {}
    total_shots = shots_data.get("total", 1) or 1
    smash_count = by_type.get("smash", 0) + by_type.get("bandeja", 0) + by_type.get("vibora", 0)
    smash_ratio = smash_count / total_shots
    speed_component = min(speed_max / 120, 1.0)
    avg_component = min(speed_avg / 70, 1.0)
    attack_power = round((speed_component * 35 + avg_component * 35 + min(smash_ratio * 3, 1.0) * 30), 1)

    # 3. Agressivité des coups
    zones = pos_data.get("zones", {})
    attack_zone_pct = zones.get("attack_pct", 0)
    fault_pct = shots_data.get("fault_pct", 0)
    aggr_speed = min(speed_avg / 60, 1.0)
    aggr_zone = attack_zone_pct / 100 if attack_zone_pct else 0
    aggr_fault = max(0, 1 - fault_pct / 50)
    aggressiveness = round((aggr_speed * 30 + aggr_zone * 40 + aggr_fault * 30), 1)

    # 5. Couverture du terrain
    surface = pos_data.get("surface_pct", 0)
    coverage = pos_data.get("coverage", {})
    h_cov = coverage.get("horizontal_pct", 0)
    v_cov = coverage.get("vertical_pct", 0)
    court_coverage = round(surface * 0.4 + h_cov * 0.3 + v_cov * 0.3, 1)

    # 6. Vitesse de service
    srv_max = srv.get("max_speed_kmh", 0)
    if srv_max > 0:
        service_speed = round(min(srv_max / 100, 1.0) * 70 + min(srv_speed / 80, 1.0) * 30, 1)
    else:
        service_speed = 0

    return {
        "service_control": min(service_control, 100),
        "attack_power": min(attack_power, 100),
        "aggressiveness": min(aggressiveness, 100),
        "targeting": min(targeting_score, 100),  # 4. Coups vers les espaces non couverts
        "court_coverage": min(court_coverage, 100),
        "service_speed": min(service_speed, 100),
    }


def _compute_targeting_score(
    seq: EventSeq,
    fidx: FrameIndex,
    ball: pd.DataFrame | None,
    player: str,
) -> float:
    """Score how well a player targets uncovered spaces (0–100).

    For each shot, distance between the bounce and the nearest opponent at
    that moment; 4 m or more on average = 100.
    """
    if ball is None or ball.empty:
        return 0

    opp_players = TEAM_PLAYERS[_opponent(PLAYER_TEAM[player])]
    distances = []
    for k in range(seq.n):
        if not (seq.is_hit(k) and seq.in_rally[k] and seq.player[k] == player):
            continue
        if _safe_float(seq.frame[k]) <= 0:
            continue
        bounce = None
        half = seq.hitter_half(k, PLAYER_TEAM[player])
        for j in range(k + 1, min(seq.n, k + 8)):
            if seq.event[j] == "floor_bounce":
                bx, by = _safe_float(seq.x[j]), _safe_float(seq.y[j])
                # Only a ball landing in the opponents' half targets them: one
                # that dropped in the hitter's own half is far from them, not
                # well placed
                if bx > 0 and by > 0 and not _on_own_side(by, half):
                    bounce = (bx, by, seq.frame[j])
                break
            if seq.event[j] == "player_hit":
                break
        if bounce is None:
            continue

        bx, by, bf = bounce
        best = math.inf
        for opp in opp_players:
            near = fidx.window(opp, bf - 5, bf + 5)
            if near.empty:
                continue
            ox = pd.to_numeric(near["x_m"], errors="coerce").to_numpy(dtype=float)
            oy = pd.to_numeric(near["y_m"], errors="coerce").to_numpy(dtype=float)
            ok = np.isfinite(ox) & np.isfinite(oy) & (ox > 0) & (oy > 0)
            if np.any(ok):
                best = min(best, float(np.min(np.hypot(ox[ok] - bx, oy[ok] - by))))
        if best < math.inf:
            distances.append(best)

    if not distances:
        return 0
    return round(min(float(np.mean(distances)) / 4.0, 1.0) * 100, 1)
