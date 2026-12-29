from unittest.mock import MagicMock

import pytest

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceService


def test_parse_version_servo_build():
    r = gp.parse_version(["[VER:1.1h.26122724:]", "[OPT:ZHL,127,32768]", "ok"])
    assert r == {"version": "1.1h.26122724", "grbl": "1.1h", "build": 26122724, "release": "1.0.0"}
    assert gp.servo_supported(r["build"])


def test_parse_version_without_build():
    r = gp.parse_version(["[VER:1.1h:]", "ok"])
    assert r["build"] is None and r["grbl"] == "1.1h"
    assert not gp.servo_supported(r["build"])
    assert gp.parse_version(["ok"]) is None


def test_older_build_is_not_servo():
    assert not gp.servo_supported(26122723 - 1000)


def test_parse_vg():
    r = gp.parse_vg("[VG:10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000,VF=1.00,VM=1]")
    assert r["x"] == {"d0": 10.0, "kff": 1.69, "kp": 0.6, "ki": 0.0}
    assert r["y"]["d0"] == 9.0 and r["y"]["kff"] == 1.58
    assert r["speed_factor"] == 1.0 and r["servo_enabled"] is True
    assert gp.parse_vg("[VG:1,2,3]") is None
    assert gp.parse_vg("ok") is None


def _svc_with_replies(lines):
    svc = DeviceService()
    dev = MagicMock()
    dev.dev.timeout = 1
    dev.dev.readline.side_effect = [l.encode() + b"\r\n" for l in lines]
    svc._device = dev
    return svc, dev


def test_read_firmware_info_on_servo_firmware():
    svc, dev = _svc_with_replies([
        "[VER:1.1h.26122724:]", "[OPT:ZHL,127,32768]", "ok",
        "[VG:10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000,VF=1.00,VM=1]", "ok",
    ])
    svc._read_firmware_info(dev)
    assert svc.servo_firmware
    assert svc.servo_settings["speed_factor"] == 1.0
    assert svc.version() == "GRBL 1.1h build 26122724"
    written = [c.args[0] for c in dev.dev.write.call_args_list]
    assert written == [b"$I\n", b"$VG\n"]


def test_read_firmware_info_on_old_firmware_skips_vg():
    svc, dev = _svc_with_replies(["[VER:1.1h:]", "ok"])
    svc._read_firmware_info(dev)
    assert not svc.servo_firmware and svc.servo_settings is None
    assert [c.args[0] for c in dev.dev.write.call_args_list] == [b"$I\n"]


def test_firmware_read_again_after_warm_up():
    # Right after power-on the firmware warms up and answers $I with an error; the
    # first status poll in Idle asks again (seen on the machine, 2026-12-29).
    idle = "<Idle|MPos:0.000,0.000,0.000|FS:0,0|Mat:0,0.0|Enc:0.000,0.000>"
    svc, dev = _svc_with_replies([
        "error:7",
        idle,
        "[VER:1.1h.26122907:]", "[FW:1.8.1:26122907]", "ok",
        "[VG:10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000,VF=1.00]", "ok",
        idle,
    ])
    svc._fw_retries = 5
    svc._read_firmware_info(dev)
    assert svc.firmware is None
    assert svc.status() == "ready"
    assert svc.firmware["release"] == "1.8.1" and svc.servo_firmware
    assert svc._fw_retries == 4


@pytest.mark.parametrize("mode,cmd", [("slow", b"$VF=0.80\n"), ("normal", b"$VF=1.00\n"), ("fast", b"$VF=1.20\n")])
def test_apply_speed_sends_factor(mode, cmd):
    svc, dev = _svc_with_replies(["[VF:1.00]", "ok"])
    svc.firmware = {"version": "1.1h.26122724", "grbl": "1.1h", "build": 26122724}
    svc.apply_speed(dev, mode)
    assert dev.dev.write.call_args.args[0] == cmd


def test_apply_speed_raises_when_rejected():
    svc, dev = _svc_with_replies(["error:3"])
    svc.firmware = {"version": "1.1h.26122724", "grbl": "1.1h", "build": 26122724}
    with pytest.raises(RuntimeError):
        svc.apply_speed(dev, "fast")


def test_apply_speed_sends_nothing_on_old_firmware():
    svc, dev = _svc_with_replies([])
    svc.apply_speed(dev, "fast")
    dev.dev.write.assert_not_called()
