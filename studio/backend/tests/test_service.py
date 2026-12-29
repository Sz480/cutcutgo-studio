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


def test_unarmed_job_sends_no_log_commands():
    svc, dev = _svc(["<Idle|MPos:0,0,0>"])
    with patch("studio.backend.device_service.time.sleep"):
        svc.run_job(lambda d: None, threading.Event())
    assert _written(dev) == []


# ── endpoints ─────────────────────────────────────────────────────────────────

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
