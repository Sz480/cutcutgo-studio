"""Firmware 1.1.0: release name, one mat state ($MAT, Mat field), $IO."""
import threading
from unittest.mock import MagicMock, patch

import pytest

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceService

V110 = ["[VER:1.1h.26122801:]", "[FW:1.1.0:26122801]", "[OPT:ZHL,127,32768]", "ok"]


@pytest.fixture(autouse=True)
def _no_sleep():
    with patch("studio.backend.device_service.time.sleep"):
        yield


def _svc(release="1.1.0") -> DeviceService:
    svc = DeviceService()
    dev = MagicMock()
    dev.pressure = 8.5
    dev.cancel_check = None
    dev.y_ref_job = False
    dev.dev.readline.return_value = b"<Idle|MPos:0,0,0|Mat:0,0.0>\r\n"
    svc._device = dev
    svc.firmware = {"version": "1.1h.26122801", "grbl": "1.1h", "build": 26122801, "release": release}
    return svc


# ── parsing ───────────────────────────────────────────────────────────────────

def test_release_from_fw_line():
    r = gp.parse_version(V110)
    assert r["release"] == "1.1.0" and r["build"] == 26122801 and r["grbl"] == "1.1h"
    assert gp.servo_supported(r["build"]) and gp.mat_supported(r["release"])


def test_release_of_known_and_unknown_builds():
    assert gp.parse_version(["[VER:1.1h.26122724:]", "ok"])["release"] == "1.0.0"
    assert gp.parse_version(["[VER:1.1h.26122723:]", "ok"])["release"] is None
    assert gp.parse_version(["[VER:1.1h:]", "ok"])["release"] is None
    assert not gp.mat_supported("1.0.0") and not gp.mat_supported(None)
    assert gp.mat_supported("1.2.0") and gp.mat_supported("2.0.0")


def test_mat_field_and_mat_reply():
    assert gp.parse_mat_field(b"<Idle|MPos:0.000,0.000,0.000|FS:0,0|Mat:1,10.0>\r\n") == {
        "loaded": True, "feed_mm": 10.0}
    assert gp.parse_mat_field("<Idle|MPos:0,0,0>") is None
    assert gp.parse_mat("[MAT:0,0.0,25.0]") == {"loaded": False, "feed_mm": 0.0, "load_mm": 25.0}


def test_parse_io():
    replies = [
        "[IO:A,ANSEL=0000FFFF,TRIS=0000C6FF,PORT=00000010]",
        "[IO:B,ANSEL=0000CFFF,TRIS=0000FFFF,PORT=00003000]",
        "[AD:512,-1,1023," + ",".join(["0"] * 25) + "]",
        "ok",
    ]
    io = gp.parse_io(replies)
    assert io["ports"]["A"] == {"ansel": 0xFFFF, "tris": 0xC6FF, "port": 0x10}
    assert io["ports"]["B"]["port"] == 0x3000
    assert io["adc"][:3] == [512, -1, 1023] and len(io["adc"]) == 28
    assert gp.parse_io(["error:9"]) is None


# ── device service ────────────────────────────────────────────────────────────

def test_status_poll_takes_mat_state_from_firmware():
    svc = _svc()
    svc._pos_y = 7.0
    svc._mat_state = "out"
    svc._device.dev.readline.return_value = b"<Idle|MPos:0,0,0|Mat:1,50.0>\r\n"
    assert svc.status() == "ready"
    assert svc._mat_state == "loaded" and svc.mat_feed_mm() == 50.0
    assert svc._pos_y == 0.0          # a load syncs G-code Y to 0 in the firmware


def test_mat_load_uses_mat_command_and_waits_for_new_state():
    svc = _svc()
    svc._mat_state = "out"
    svc._device.dev.readline.side_effect = [
        b"ok\r\n",                                  # G01Z0F10
        b"<Idle|MPos:0,0,0|Mat:0,0.0>\r\n",         # state before
        b"[MAT:0,0.0,10.0]\r\n", b"ok\r\n",         # $MAT=12
        b"<Idle|MPos:0,0,0|Mat:0,0.0>\r\n",         # ok came before the move started
        b"<Run|MPos:0,0,0|Mat:0,0.0>\r\n",
        b"<Idle|MPos:0,0,0|Mat:1,12.0>\r\n",
    ]
    svc.mat_move("load", 12)
    written = [c.args[0] for c in svc._device.dev.write.call_args_list]
    assert b"$MAT=12\n" in written
    assert not any(w.startswith(b"G01Y") for w in written)
    assert svc._mat_state == "loaded" and svc.mat_feed_mm() == 12.0


def test_mat_eject_noop_when_firmware_says_out():
    svc = _svc()
    svc._device.dev.readline.side_effect = [b"ok\r\n", b"<Idle|MPos:0,0,0|Mat:0,0.0>\r\n"]
    svc.mat_move("eject")
    written = [c.args[0] for c in svc._device.dev.write.call_args_list]
    assert not any(w.startswith(b"$MAT") for w in written)


def test_mat_eject_rejected_by_firmware_raises():
    svc = _svc()
    svc._device.dev.readline.side_effect = [
        b"ok\r\n", b"<Idle|MPos:0,0,0|Mat:1,10.0>\r\n", b"error:9\r\n"]
    with pytest.raises(RuntimeError, match="error:9"):
        svc.mat_move("eject")


def test_old_firmware_keeps_gcode_mat_moves():
    svc = _svc(release="1.0.0")
    svc._mat_state = "out"
    svc._device.dev.readline.return_value = b"<Idle|MPos:0,0,0>\r\n"
    svc.mat_move("load", 10)
    written = [c.args[0] for c in svc._device.dev.write.call_args_list]
    assert any(w.startswith(b"G01Y10") for w in written)
    assert not any(w.startswith(b"$MAT") for w in written)


def test_read_io_needs_new_firmware_and_is_not_logged():
    old = _svc(release="1.0.0")
    with pytest.raises(RuntimeError, match="1.1.0"):
        old.read_io()
    svc = _svc()
    svc._device.dev.readline.side_effect = [
        b"[IO:A,ANSEL=0000FFFF,TRIS=0000FFFF,PORT=00000000]\r\n", b"[AD:1,2,3]\r\n", b"ok\r\n"]
    io = svc.read_io()
    assert io["adc"] == [1, 2, 3]
    assert not any("$IO" in line for line in svc.get_log())
