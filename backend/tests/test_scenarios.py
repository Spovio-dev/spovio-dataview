"""Scénarios padel pour spovio_metrics. Chaque test décrit le comportement ATTENDU.

Lancer depuis backend/ : pytest tests/test_scenarios.py
(Équipe A = J1/J2 côté y<10, équipe B = J3/J4 côté y>10.)

Les scénarios marqués ``xfail`` échouent encore : ce sont les repères des
règles du score, à corriger une à une d'après le match annoté
(ground_truth/), et à ajuster si la vidéo les contredit.  strict=True : un
scénario qui se met à passer fait échouer la suite, pour retirer son xfail ;
raises=AssertionError : un scénario qui plante (KeyError...) n'est pas un
échec attendu.
"""
import pandas as pd
import pytest

from spovio_metrics import compute_all
from spovio_metrics.intensity import _acceleration_timeline
from spovio_metrics.position import compute_position, _compute_surface_grid


def pending_rule(reason):
    """Scénario pas encore respecté (règle à décider sur la vidéo annotée)."""
    return pytest.mark.xfail(reason=reason, strict=True, raises=AssertionError)


POS = {"J1": (7.5, 3), "J2": (2.5, 3), "J3": (2.5, 17), "J4": (7.5, 17)}


def players(n=1200):
    return pd.DataFrame([
        {"frame": f, "t": f / 25, "player": p, "x_m": x, "y_m": y, "speed_ms": 0.5, "in_play": True}
        for f in range(n) for p, (x, y) in POS.items()])


def H(f, p):               # frappe
    return (f, "player_hit", p, POS[p][0], POS[p][1])


def E(f, ev, y=None, x=5.0):  # événement de balle
    return (f, ev, None, x, y)


def run(events, rallies, serves=None):
    """rallies : [(n°, serveur, début, fin)] ; serves : [(frame, serveur)]"""
    hits = pd.DataFrame(events, columns=["frame", "event", "player", "X", "Y"])
    hits["t_s"] = hits.frame / 25
    hits["speed_out_ms"] = 12.0
    r = pd.DataFrame(rallies, columns=["rally", "server", "start_frame", "end_frame"])
    serves = serves or [(s, p) for _, p, s, _ in rallies]
    s = pd.DataFrame([{"frame_hit": f, "serve_player": int(p[1]), "team": "", "side": "right",
                       "phase": "match", "status": "ok"} for f, p in serves])
    return compute_all({"players_frames": players(), "hits_events": hits,
                        "rallies_selected": r, "serves_all": s})["analytics"]


def score(a):
    return {t: a["match_stats"][t]["points_won"] for t in "AB"}


def serve_in(f, p="J1"):   # service valide
    return [H(f, p), E(f + 5, "net_crossing", 10), E(f + 12, "floor_bounce", 14)]


@pending_rule("filet : judge_shot et _mark_in_rally arrêtent le point au net_hit même si la balle passe")
def test_balle_qui_touche_le_filet_et_passe():
    ev = serve_in(100) + [H(125, "J3"), E(130, "net_crossing", 10), E(140, "floor_bounce", 6),
                          H(155, "J1"), E(160, "net_hit", 10), E(161, "net_crossing", 10),
                          E(170, "floor_bounce", 12)]
    assert score(run(ev, [(1, "J1", 100, 200)])) == {"A": 1, "B": 0}


@pending_rule("service : le carré de service n'est pas vérifié")
def test_double_faute_service_trop_long():
    ev = [H(100, "J1"), E(105, "net_crossing", 10), E(115, "floor_bounce", 18.5)]
    a = run(ev, [(1, "J1", 100, 160)])
    assert score(a) == {"A": 0, "B": 1} and a["match_stats"]["A"]["aces"] == 0


def smash_qui_revient():
    ev = serve_in(100) + [H(125, "J3"), E(130, "net_crossing", 10), E(140, "floor_bounce", 6),
                          H(155, "J1"), E(160, "net_crossing", 10), E(165, "floor_bounce", 14),
                          E(175, "wall_Y20", 20), E(185, "net_crossing", 10),
                          E(195, "floor_bounce", 7)]
    return run(ev, [(1, "J1", 100, 230)])


@pending_rule("balle revenue : donnée aux adversaires (frappe ratée par l'IA ?), à trancher en vidéo")
def test_smash_qui_revient_est_gagnant():
    assert score(smash_qui_revient()) == {"A": 1, "B": 0}


def test_point_incertain_frappe_non_determinee():
    s = smash_qui_revient()["shots"]["J1"]["status_counts"]
    assert s["incertain"] == 1, s


def test_smash_par_3():
    ev = serve_in(100) + [H(125, "J3"), E(130, "net_crossing", 10), E(140, "floor_bounce", 6),
                          H(155, "J1"), E(160, "net_crossing", 10), E(165, "floor_bounce", 14),
                          E(180, "ball_out", 21)]
    assert score(run(ev, [(1, "J1", 100, 230)])) == {"A": 1, "B": 0}


@pending_rule("rebond près de sa vitre : traité comme contact vitre, faute incertaine à décider")
def test_rebond_dans_son_camp_pres_de_sa_vitre():
    ev = serve_in(100) + [H(125, "J3"), E(130, "floor_bounce", 19.7)]
    assert score(run(ev, [(1, "J1", 100, 180)])) == {"A": 1, "B": 0}


@pending_rule("fin du point : la dernière frappe décide, pas la faute qui la précède")
def test_frappe_reflexe_apres_vitre_directe():
    ev = serve_in(100) + [H(125, "J3"), E(130, "net_crossing", 10), E(140, "floor_bounce", 6),
                          H(155, "J1"), E(160, "net_crossing", 10), E(168, "wall_Y20", 20),
                          H(175, "J3"), E(180, "net_hit", 10)]
    assert score(run(ev, [(1, "J1", 100, 230)])) == {"A": 0, "B": 1}


@pending_rule("1er service raté : seul un service sans retour est reconnu")
def test_service_long_renvoye_puis_2e_service():
    ev = [H(100, "J1"), E(105, "net_crossing", 10), E(115, "floor_bounce", 18.5),
          H(125, "J3"), E(130, "net_crossing", 10), E(140, "floor_bounce", 5)]
    ev += serve_in(250)
    a = run(ev, [(1, "J1", 100, 170), (2, "J1", 250, 300)])
    assert a["match_rallies_count"] == 2 and a["point_confidence"]["points"] == 1, score(a)


@pending_rule("services oubliés : seuls ceux d'un serveur sans rallye sont ajoutés")
def test_service_absent_de_rallies_selected():
    ev = serve_in(100) + serve_in(500)
    a = run(ev, [(1, "J1", 100, 160)], serves=[(100, "J1"), (500, "J1")])
    assert a["point_confidence"]["points"] == 2


def test_direction_identique_des_deux_cotes():
    """Même coup vu par le frappeur, depuis chaque extrémité : x est en miroir."""
    near = [H(100, "J1"), E(105, "net_crossing", 10), E(112, "floor_bounce", 14, x=8.5)]
    far = [H(100, "J3"), E(105, "net_crossing", 10), E(112, "floor_bounce", 6, x=1.5)]
    a = run(near, [(1, "J1", 100, 160)])["shots"]["J1"]["hit_aiming"]
    b = run(far, [(1, "J3", 100, 160)])["shots"]["J3"]["hit_aiming"]
    assert a == b, (a, b)


def changement_de_cote():
    """Joueur immobile, même place relative, avant et après changement de côté."""
    return pd.DataFrame([{"frame": f, "t": f / 25, "player": "J1", "in_play": True, "speed_ms": 0.0,
                          "x_m": 7.5 if f < 500 else 2.5, "y_m": 3 if f < 500 else 17}
                         for f in range(1000)])


def test_couverture_apres_changement_de_cote():
    c = compute_position(changement_de_cote(), None, "J1")["coverage"]
    assert c["vertical_pct"] <= 15 and c["horizontal_pct"] <= 15, c


def test_surface_couverte_max_100():
    grid = pd.DataFrame([{"x_m": x / 2, "y_m": y / 2} for x in range(20) for y in range(40)])
    assert _compute_surface_grid(grid) <= 100


@pending_rule("accélération : moyenne sur 1 s choisie contre les sauts de tracking")
def test_pic_acceleration_non_ecrase():
    """Départ 0 -> 4 m/s en 0,5 s (8 m/s²), maintien 0,5 s, puis freinage."""
    v = [0] * 50 + [4 * i / 12 for i in range(13)] + [4] * 12 + [4 - 4 * i / 12 for i in range(13)] + [0] * 50
    d = pd.DataFrame({"speed_ms": v, "frame": range(len(v)), "t": [i / 25 for i in range(len(v))]})
    peak = _acceleration_timeline(d)[1]["value"]
    assert peak >= 6, f"pic affiché {peak} m/s²"


def test_fichier_sans_colonne_t():
    hits = pd.DataFrame(columns=["frame", "event", "player"])
    compute_all({"players_frames": players(50).drop(columns="t"), "hits_events": hits})
