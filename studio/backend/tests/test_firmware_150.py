"""Job speed per firmware: 25 / 35 / 40 mm/s from 1.6.0 on (1.7.0 cleanup)."""
from unittest.mock import MagicMock

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceService


def _svc(release) -> DeviceService:
    svc = DeviceService()
    svc._device = MagicMock()
    svc.firmware = {"version": "1.1h.26122905", "grbl": "1.1h", "build": 26122905, "release": release}
    return svc


def test_speed_factors():
    assert [gp.speed_factor(m, "1.7.0") for m in ("slow", "normal", "fast")] == [1.0, 1.4, 1.6]
    assert gp.speed_factor("fast", "1.6.0") == 1.6
    assert gp.speed_factor("fast", "1.5.0") == 1.2
    assert gp.speed_factor("slow", None) == 0.8


def test_apply_speed_170():
    svc = _svc("1.7.0")
    sent = []
    svc._send_raw_with_replies = lambda d, cmd, timeout_s=5.0, **kw: (sent.append(cmd), ["ok"])[1]
    svc.apply_speed(svc._device, "normal")
    assert sent[-1] == b"$VF=1.40"
