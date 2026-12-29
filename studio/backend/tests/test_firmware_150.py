"""Firmware 1.5.0: servo speed/acceleration limits ($VA) and the test speed factor."""
from unittest.mock import MagicMock

import pytest

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceService


def _svc(release="1.5.0") -> DeviceService:
    svc = DeviceService()
    svc._device = MagicMock()
    svc.firmware = {"version": "1.1h.26122903", "grbl": "1.1h", "build": 26122903, "release": release}
    return svc


def test_parse_va():
    assert gp.parse_va("[VA:50.0,50.0,300,300,45.0]") == {
        "vx": 50.0, "vy": 50.0, "ax": 300.0, "ay": 300.0, "umax": 45.0}
    assert gp.parse_va("[VA:50.0,50.0]") is None
    assert gp.limits_supported("1.5.0") and not gp.limits_supported("1.4.0")


def test_speed_override_used_by_apply_speed():
    svc = _svc()
    sent = []
    svc._send_raw_with_replies = lambda d, cmd, timeout_s=5.0, **kw: (sent.append(cmd), ["[VF:3.00]", "ok"])[1]
    svc.set_speed_override(3.0)
    svc.apply_speed(svc._device, "normal")
    assert sent[-1] == b"$VF=3.00"
    svc.set_speed_override(None)
    svc.apply_speed(svc._device, "fast")
    assert sent[-1] == b"$VF=1.20"


def test_speed_override_needs_150_and_range():
    with pytest.raises(RuntimeError):
        _svc("1.4.0").set_speed_override(2.0)
    with pytest.raises(ValueError):
        _svc().set_speed_override(9.0)


def test_speed_factors_160():
    assert gp.speed_factor("normal", "1.6.0") == 3.0
    assert gp.speed_factor("fast", "1.6.0") == 4.0
    assert gp.speed_factor("fast", "1.5.0") == 1.2
    assert gp.speed_factor("slow", None) == 0.8
    svc = _svc("1.6.0")
    sent = []
    svc._send_raw_with_replies = lambda d, cmd, timeout_s=5.0, **kw: (sent.append(cmd), ["ok"])[1]
    svc.apply_speed(svc._device, "slow")
    assert sent[-1] == b"$VF=2.00"
