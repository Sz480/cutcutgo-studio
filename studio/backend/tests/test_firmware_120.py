"""Firmware 1.2.0: carriage light ($LIGHT) and colour sensor ($SN)."""
from unittest.mock import MagicMock

import pytest

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceService


def _svc(release="1.2.0") -> DeviceService:
    svc = DeviceService()
    dev = MagicMock()
    svc._device = dev
    svc.firmware = {"version": "1.1h.26122804", "grbl": "1.1h", "build": 26122804, "release": release}
    svc._query_state = lambda d, trace=False: "ready"     # machine at rest
    return svc


def test_parse_sn_and_light():
    assert gp.parse_sn(["[SN:120,3400,560,1,0]", "ok"]) == {
        "red": 120, "green": 3400, "blue": 560, "light": True, "range_lux": 375}
    assert gp.parse_sn(["[SN:0,0,0,0,1]"])["range_lux"] == 10000
    assert gp.parse_sn(["[SN:ERR=nak]", "ok"]) == {"error": "nak"}
    assert gp.parse_sn(["ok"]) is None
    assert gp.parse_light(["[LIGHT:1]", "ok"]) is True
    assert gp.parse_light(["[LIGHT:0]"]) is False
    assert gp.sensor_supported("1.2.0") and not gp.sensor_supported("1.1.2")


def test_read_sensor_quiet_and_range_switch():
    svc = _svc()
    svc._device.dev.readline.side_effect = [b"[SN:1,2,3,0,0]\r\n", b"ok\r\n"]
    assert svc.read_sensor()["green"] == 2
    assert not any("$SN" in line for line in svc.get_log())       # polled: not logged
    svc._device.dev.readline.side_effect = [b"[SN:1,2,3,0,1]\r\n", b"ok\r\n"]
    assert svc.read_sensor(True)["range_lux"] == 10000
    assert b"$SN=1\n" in [c.args[0] for c in svc._device.dev.write.call_args_list]


def test_sensor_errors():
    svc = _svc()
    svc._device.dev.readline.side_effect = [b"[SN:ERR=nak]\r\n", b"ok\r\n"]
    with pytest.raises(RuntimeError, match="antwortet nicht"):
        svc.read_sensor()
    with pytest.raises(RuntimeError, match="1.2.0"):
        _svc("1.1.2").read_sensor()
    with pytest.raises(RuntimeError, match="1.2.0"):
        _svc("1.1.2").set_light(True)


def test_set_light():
    svc = _svc()
    svc._device.dev.readline.side_effect = [b"[LIGHT:1]\r\n", b"ok\r\n"]
    assert svc.set_light(True) is True
    assert b"$LIGHT=1\n" in [c.args[0] for c in svc._device.dev.write.call_args_list]


def test_sensor_poll_skipped_while_moving():
    """The firmware answers $SN with error:8 while moving: the poll is skipped instead (1.7.0)."""
    from studio.backend.device_service import DeviceBusyError
    svc = _svc()
    svc._query_state = lambda d, trace=False: "moving"
    with pytest.raises(DeviceBusyError):
        svc.read_sensor()
    assert not svc._device.dev.write.called
