"""Firmware 1.3.0: live encoder position (|Enc:) and buttons (|Pn:) in the '?' report."""
from studio.backend import grbl_protocol as gp

REPORT = b"<Idle53199|MPos:0.000,0.000,0.000|FS:0,0|Pn:P|Mat:1,10.0|Enc:12.345,-3.210|Pn:HU>\r\n"


def test_enc_field():
    assert gp.parse_enc_field(REPORT) == (12.345, -3.21)
    assert gp.parse_enc_field("<Idle|MPos:0,0,0|Mat:0,0.0>") is None


def test_buttons():
    assert gp.parse_buttons(REPORT) == "HU"
    assert gp.parse_buttons("<Idle|MPos:0,0,0|Mat:0,0.0|Enc:0.000,0.000>") == ""
    # GRBL's own Pn field (probe pin, always P on this machine) is not a button
    assert gp.parse_buttons("<Idle|MPos:0,0,0|Pn:P|Mat:0,0.0|Enc:0.000,0.000>") == ""


def test_mat_field_still_parsed_with_new_fields():
    assert gp.parse_mat_field(REPORT) == {"loaded": True, "feed_mm": 10.0}


def test_vg_drive_modes():
    base = "[VG:10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000,VF=1.00,VM={}]"
    assert gp.parse_vg(base.format(0))["drive"] == "burst"
    assert gp.parse_vg(base.format(1))["drive"] == "servo"
    r = gp.parse_vg(base.format(2))
    assert r["drive"] == "vitro" and r["servo_enabled"] is True
    assert gp.vitro_pid_supported("1.4.0") and not gp.vitro_pid_supported("1.3.0")
