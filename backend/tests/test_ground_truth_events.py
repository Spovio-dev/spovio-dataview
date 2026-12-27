"""The event sheet (ground_truth/events.py) that measures the AI on video."""

import importlib.util
import sys
from pathlib import Path

import pytest

GT = Path(__file__).resolve().parent.parent / "ground_truth"
DATA = GT.parent / "data" / "match24-12-4min"
sys.path.insert(0, str(GT))
_spec = importlib.util.spec_from_file_location("gt_events", GT / "events.py")
ev = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ev)


def test_ai_serve_side_is_the_image_side():
    # far team faces the camera: its image left is the server's right
    assert ev.side_of_server("far", "left") == "droite"
    assert ev.side_of_server("near", "right") == "droite"


def test_ai_serve_side_counter_test():
    assert ev.side_of_server("far", "right") == "gauche"
    assert ev.side_of_server("near", "left") == "gauche"


def test_side_wall_glass_or_mesh_follows_the_court_variant():
    # 3 m from the back wall, 2.5 m high: above the 2 m step of variant 1
    assert ev.side_wall_kind(3.0, 2.5, variant=1) == "grillage"
    assert ev.side_wall_kind(3.0, 2.5, variant=2) == "vitre"


def test_side_wall_counter_test():
    assert ev.side_wall_kind(1.0, 2.5, variant=1) == "vitre"  # first 3 m high step
    assert ev.side_wall_kind(5.0, 0.5, variant=2) == "grillage"  # centre: mesh only


def _ai(n, rally, kind):
    return {"n": n, "echange": rally, "evenement": kind, "ia_detail": "", "moment": "0:00.00", "frame": 0}


def _line(n, verdict, kind=None, rally="", correction="", moment_s=None):
    return {"n": n, "echange": rally, "moment_s": moment_s, "evenement": kind,
            "verdict": verdict, "correction": correction, "remarque": ""}


def test_measure_precision_recall_and_detail():
    ai = [_ai("E001", "1", ev.HIT), _ai("E002", "1", ev.HIT), _ai("E003", "1", ev.HIT),
          _ai("E004", "1", ev.HIT)]
    sheet = [_line("E001", "ok"), _line("E002", "ok"), _line("E003", "autre", correction="J2"),
             _line("E004", "faux"), _line("", "manquant", ev.HIT, rally="1", moment_s=3.0)]
    s = ev.measure(ai, sheet, {"1": (0.0, 10.0)})["stats"][ev.HIT]
    assert s["precision"] == pytest.approx(3 / 4)  # E004 never happened
    assert s["recall"] == pytest.approx(3 / 4)  # one real hit missed
    assert s["detail"] == pytest.approx(2 / 3)  # E003 had the wrong player


def test_recall_counter_test_half_checked_rally_is_left_out():
    # rally 2 is not checked to the end: its found events and its misses
    # say nothing about the recall
    ai = [_ai("E001", "1", ev.HIT), _ai("E002", "2", ev.HIT), _ai("E003", "2", ev.HIT)]
    sheet = [_line("E001", "ok"), _line("E002", "ok"),
             _line("", "manquant", ev.HIT, moment_s=15.0)]
    m = ev.measure(ai, sheet, {"1": (0.0, 10.0), "2": (12.0, 20.0)})
    s = m["stats"][ev.HIT]
    assert m["rallies_done"] == 1
    assert s["recall"] == pytest.approx(1.0)
    assert s["unchecked"] == 1


def test_sheet_from_excel_is_read(tmp_path):
    sheet = tmp_path / "s.csv"
    sheet.write_bytes(("n;echange;moment;evenement;ia_detail;verdict;correction;remarque\n"
                       "E001;1;1:30.92;Service;J4;OK;;\n"
                       ";1;1:31,50;Filet touché;;Manquant;;vu à la vidéo\n").encode("cp1252"))
    rows, problems = ev.load_sheet(sheet)
    assert problems == []
    assert [r["verdict"] for r in rows] == ["ok", "manquant"]
    assert rows[1]["evenement"] == ev.NET and rows[1]["moment_s"] == pytest.approx(91.5)


def test_sheet_counter_test_unclear_lines_are_refused(tmp_path):
    sheet = tmp_path / "s.csv"
    sheet.write_text("n,echange,moment,evenement,ia_detail,verdict,correction,remarque\n"
                     "E001,1,1:30.92,Service,J4,autre,,\n"
                     ",1,,Smash,,manquant,,\n"
                     "E002,1,1:31.00,Frappe,J1,peut-etre,,\n", encoding="utf-8")
    rows, problems = ev.load_sheet(sheet)
    assert rows == [] and len(problems) == 3


@pytest.mark.skipif(not DATA.exists(), reason="match24-12-4min data not present")
def test_real_match_sheet_lists_every_match_serve_once():
    rows = ev.ai_rows(DATA)
    serves = [r for r in rows if r["evenement"] == ev.SERVICE]
    assert len(serves) == 15  # the warm-up serve is left out
    assert [r["n"] for r in rows] == [f"E{i:03d}" for i in range(1, len(rows) + 1)]
    # the first serve of each server run is from the server's right
    firsts = [s for i, s in enumerate(serves) if i == 0 or s["ia_detail"][:2] != serves[i - 1]["ia_detail"][:2]]
    assert all("sert à droite" in s["ia_detail"] for s in firsts)


@pytest.mark.skipif(not DATA.exists(), reason="match24-12-4min data not present")
def test_real_match_counter_test_not_every_serve_is_from_the_right():
    rows = ev.ai_rows(DATA)
    assert any("sert à gauche" in r["ia_detail"] for r in rows if r["evenement"] == ev.SERVICE)


def test_each_rally_gets_an_end_line_after_its_last_event():
    rows = [dict(_ai("E001", "1", ev.SERVICE), frame=100), dict(_ai("E002", "1", ev.HIT), frame=110),
            dict(_ai("E003", "2", ev.SERVICE), frame=500)]
    lines = ev.with_end_rows(rows)
    assert [r["n"] for r in lines] == ["E001", "E002", "F01", "E003", "F02"]
    assert lines[2]["moment"] == rows[0]["moment"]  # the end line carries the rally's serve


def test_end_lines_counter_test_ai_numbers_do_not_move():
    rows = [dict(_ai("E001", "1", ev.SERVICE), frame=100), dict(_ai("E002", "1", ev.HIT), frame=110)]
    assert [r["n"] for r in ev.with_end_rows(rows) if r["evenement"] != ev.END] == ["E001", "E002"]


_HEAD = "n,echange,moment,evenement,ia_detail,verdict,correction,vainqueur,score,remarque\n"


def test_end_lines_are_read_with_their_winner(tmp_path):
    sheet = tmp_path / "s.csv"
    sheet.write_text(_HEAD + "F01,1,1:30.92,Fin de l'échange,,,,b,15-0,\n"
                     "F02,2,1:53.68,Fin de l'échange,,,,aucun,,1er service au filet\n"
                     ",,3:30.0,Fin de l'échange,,,,A,jeu A,service manqué par l'IA\n", encoding="utf-8")
    rows, problems = ev.load_sheet(sheet)
    assert problems == []
    assert [r["vainqueur"] for r in rows] == ["B", "AUCUN", "A"]
    ai = [dict(_ai("E001", "1", ev.SERVICE), frame=2273), dict(_ai("E002", "2", ev.SERVICE), frame=2842)]
    truth, pending = ev.truth_points(ai, rows)
    assert [(p["winning_team"], round(p["start_s"], 2)) for p in truth] == [("B", 90.92), ("A", 210.0)]
    assert pending == []  # the 'aucun' line is no point, but it is filled in


def test_end_lines_counter_test_unclear_lines_are_refused(tmp_path):
    sheet = tmp_path / "s.csv"
    sheet.write_text(_HEAD + "F01,1,1:30.92,Fin de l'échange,,,,C,,\n"
                     ",,,Fin de l'échange,,,,A,,\n", encoding="utf-8")
    rows, problems = ev.load_sheet(sheet)
    assert rows == [] and len(problems) == 2  # unknown winner; added end with no moment


def _pt(start, team, server="J1"):
    return {"start_s": start, "winning_team": team, "server": server, "end_kind": "winner"}


def test_point_report_counts_right_winners_and_extra_points():
    truth = [{"start_s": 10.0, "winning_team": "A", "score": "15-0"},
             {"start_s": 30.0, "winning_team": "B", "score": "15-15"}]
    lines = ev.point_report(truth, {"actuel": [_pt(10.2, "A"), _pt(30.1, "A"), _pt(50.0, "B")]})
    assert "bon vainqueur 1 / 2" in lines[0]
    assert any("en trop dans le moteur : 0:50.00" in line for line in lines)


def test_point_report_counter_test_unchecked_rally_is_not_extra():
    truth = [{"start_s": 10.0, "winning_team": "A", "score": "15-0"}]
    lines = ev.point_report(truth, {"actuel": [_pt(10.2, "A"), _pt(50.0, "B")]}, pending=[50.1])
    assert not any("en trop" in line for line in lines)
