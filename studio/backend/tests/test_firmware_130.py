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
