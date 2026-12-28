import threading
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceService
from studio.backend.main import app

client = TestClient(app)

FW = {"version": "1.1h.26122724", "grbl": "1.1h", "build": 26122724}
VG = "[VG:10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000,VF=1.00,VM=1]"


def _svc(lines):
    svc = DeviceService()
    dev = MagicMock()
    dev.dev.timeout = 1
    dev.dev.readline.side_effect = [l.encode() + b"\r\n" for l in lines]
    svc._device = dev
    svc.firmware = dict(FW)
    return svc, dev


def _written(dev):
    return [c.args[0].rstrip(b"\n") for c in dev.dev.write.call_args_list if c.args[0] != b"?"]


# ── parsers ───────────────────────────────────────────────────────────────────

def test_parse_vs_real_reply():
    replies = [
        "[VS:result=1 n=3 dec=3 ms=553]",
        "[XP:0,1,3]", "[YP:0,0,0]", "[XU:0,125,-37]", "[YU:0,0,0]", "ok",
    ]
    r = gp.parse_vs(replies)
    assert r["result"] == 1 and r["result_text"] == "fertig"
    assert r["dt_ms"] == 3 and r["duration_ms"] == 553
    assert r["x_counts"] == [0, 1, 3]
    assert r["x_drive"] == [0.0, 12.5, -3.7]


def test_parse_vs_joins_lines_of_25_values():
    xp = list(range(30))
    replies = ["[VS:result=1 n=30 dec=1 ms=30]",
               "[XP:" + ",".join(map(str, xp[:25])) + "]", "[XP:" + ",".join(map(str, xp[25:])) + "]"]
    assert gp.parse_vs(replies)["x_counts"] == xp


def test_parse_vt():
    r = gp.parse_vt(["[VT:n=2 window=50ms]", "[EXMEAN:1,-2]", "[EYMEAN:0,3]", "[EXMAX:4,5]", "[EYMAX:6,7]", "ok"])
    assert r == {"n": 2, "window_ms": 50, "x_mean": [1, -2], "y_mean": [0, 3], "x_max": [4, 5], "y_max": [6, 7]}
    assert gp.parse_vt(["ok"]) is None


@pytest.mark.parametrize("cmd", ["\x18", "!", "$X", "$x", " $X ", "$RST=*", "T2", "G01X1!"])
def test_blocked_terminal_commands(cmd):
    assert gp.blocked_reason(cmd)


@pytest.mark.parametrize("cmd", ["$I", "$VG", "$POS", "$H", "T0", "T1", "G01X10F10", "?"])
def test_allowed_terminal_commands(cmd):
    assert gp.blocked_reason(cmd) is None


def test_send_raw_refuses_blocked_command_without_writing():
    svc, dev = _svc([])
    with pytest.raises(ValueError):
        svc.send_raw("$X")
    dev.dev.write.assert_not_called()


# ── service functions ─────────────────────────────────────────────────────────

def test_set_servo_params_sends_vp_then_reads_vg():
    svc, dev = _svc(["[VP:...]", "ok", VG, "ok"])
    r = svc.set_servo_params(gp.DEFAULT_SERVO["x"], gp.DEFAULT_SERVO["y"])
    assert _written(dev) == [b"$VP=10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000", b"$VG"]
    assert r["x"]["kff"] == 1.69


def test_set_servo_params_reports_rejection():
    svc, dev = _svc(["error:8"])
    with pytest.raises(RuntimeError, match="abgelehnt"):
        svc.set_servo_params(gp.DEFAULT_SERVO["x"], gp.DEFAULT_SERVO["y"])


def test_servo_functions_need_servo_firmware():
    svc, _ = _svc([])
    svc.firmware = {"version": "1.1h", "grbl": "1.1h", "build": None}
    with pytest.raises(RuntimeError):
        svc.read_servo()


def test_servo_test_homes_then_moves_out_and_back():
    vs = ["[VS:result=1 n=2 dec=3 ms=500]", "[XP:0,5]", "[YP:0,0]", "[XU:0,100]", "[YU:0,0]", "ok"]
    svc, dev = _svc(["ok", "<Idle|MPos:0,0,0>"] + vs + vs)
    with patch("studio.backend.device_service.time.sleep"):
        r = svc.servo_test("x", 10.0, 25.0, 300.0)
    names = [c[0] for c in dev.mock_calls if c[0] in ("send_receive_command", "dev.write")]
    assert names[0] == "send_receive_command"                 # homing first
    dev.send_receive_command.assert_called_once_with([b"$H"])
    sent = _written(dev)
    assert sent[-2:] == [b"$VS=941,0,25,300", b"$VS=-941,0,25,300"]
    assert [run["command_counts"] for run in r["runs"]] == [941, -941]
    assert r["runs"][0]["x_drive"] == [0.0, 10.0]


def test_servo_test_stops_after_a_failed_run():
    bad = ["[VS:result=2 n=1 dec=3 ms=100]", "[XP:0]", "ok"]
    svc, dev = _svc(["ok", "<Idle|MPos:0,0,0>"] + bad)
    with patch("studio.backend.device_service.time.sleep"):
        r = svc.servo_test("y", 5.0, 10.0, 200.0)
    assert len(r["runs"]) == 1
    assert r["runs"][0]["result_text"].startswith("Abbruch")


def test_servo_test_rejects_too_long_moves():
    svc, _ = _svc([])
    with pytest.raises(ValueError):
        svc.servo_test("y", 40.0, 10.0, 200.0)   # 9325 counts > 6000


def test_armed_job_is_recorded_with_vt_and_pos():
    lines = [
        "[POS:X rel=0 th=0 Y rel=0 th=0 Xerr=1 Yerr=2]", "ok",       # $POS before
        "[VT:on]", "ok",                                             # $VT=1
        "<Idle|MPos:0,0,0>",                                         # wait until idle
        "[VT:n=1 window=50ms]", "[EXMEAN:1]", "[EYMEAN:2]", "[EXMAX:3]", "[EYMAX:4]", "ok",
        "[POS:X rel=0 th=0 Y rel=0 th=0 Xerr=1 Yerr=7]", "ok",       # $POS after
    ]
    svc, dev = _svc(lines)
    svc.joblog_armed = True
    with patch("studio.backend.device_service.time.sleep"):
        svc.run_job(lambda d: None, threading.Event())
    sent = _written(dev)
    assert sent == [b"$POS", b"$VT=1", b"$VT=0", b"$POS"]
    assert svc.last_joblog["log"]["x_max"] == [3]
    assert svc.last_joblog["encoder_errors"] == {"x": 0, "y": 5}
    assert svc.joblog_armed is False


def test_unarmed_job_sends_no_log_commands():
    svc, dev = _svc(["<Idle|MPos:0,0,0>"])
    with patch("studio.backend.device_service.time.sleep"):
        svc.run_job(lambda d: None, threading.Event())
    assert _written(dev) == []


# ── endpoints ─────────────────────────────────────────────────────────────────

def test_test_move_endpoint_validates_limits():
    svc = MagicMock()
    svc.is_connected.return_value = True
    with patch("studio.backend.routers.service.get_device_service", return_value=svc):
        assert client.post("/api/service/test-move", json={"axis": "y", "distance_mm": 30, "speed": 10, "accel": 200}).status_code == 422
        assert client.post("/api/service/test-move", json={"axis": "x", "distance_mm": 30, "speed": 100, "accel": 200}).status_code == 422
        svc.servo_test.return_value = {"runs": []}
        assert client.post("/api/service/test-move", json={"axis": "x", "distance_mm": 30, "speed": 25, "accel": 300}).status_code == 200


def test_raw_endpoint_reports_blocked_command():
    svc = MagicMock()
    svc.is_connected.return_value = True
    svc.send_raw.side_effect = ValueError("'$X' (Alarm entsperren) ist gesperrt.")
    with patch("studio.backend.routers.device.get_device_service", return_value=svc):
        r = client.post("/api/device/raw", json={"cmd": "$X"})
    assert r.status_code == 422
    assert "gesperrt" in r.json()["detail"]


def test_service_needs_connection():
    svc = MagicMock()
    svc.is_connected.return_value = False
    with patch("studio.backend.routers.service.get_device_service", return_value=svc):
        assert client.get("/api/service/servo").status_code == 409
