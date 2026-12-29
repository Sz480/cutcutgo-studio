import threading
import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from studio.backend.main import app
from studio.backend.device_service import DeviceService

client = TestClient(app)


def test_device_status_no_device():
    """When device service is not connected, status returns not_found."""
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.is_connected.return_value = False
        mock_get.return_value = svc
        response = client.get("/api/device/status")
    assert response.status_code == 200
    data = response.json()
    assert data["connected"] is False
    assert data["status"] == "not_found"


def test_device_status_connected():
    """When device_service reports ready, endpoint reflects it."""
    mock_svc = MagicMock()
    mock_svc.is_connected.return_value = True
    mock_svc.status.return_value = "ready"
    mock_svc.version.return_value = "GRBL 1.1h build 26122724"
    mock_svc.port = "/dev/ttyUSB0"
    mock_svc.firmware = {"version": "1.1h.26122724", "grbl": "1.1h", "build": 26122724}
    mock_svc.servo_firmware = True
    mock_svc.servo_settings = {"speed_factor": 1.0, "servo_enabled": True}
    with patch("studio.backend.routers.device.get_device_service", return_value=mock_svc):
        response = client.get("/api/device/status")
    assert response.status_code == 200
    data = response.json()
    assert data["connected"] is True
    assert data["status"] == "ready"
    assert data["version"] == "GRBL 1.1h build 26122724"
    assert data["firmware_build"] == 26122724
    assert data["servo"] is True
    assert data["servo_settings"]["speed_factor"] == 1.0


def test_device_connect_not_found():
    """POST /connect when no device → 404."""
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.connect.side_effect = RuntimeError("No CutCutGo device found")
        mock_get.return_value = svc
        response = client.post("/api/device/connect")
    assert response.status_code == 404


# ── DeviceService unit tests ──────────────────────────────────────────────────

def _make_svc(pos_x=0.0, pos_y=0.0, tool_state="up"):
    """Build a DeviceService with a mock device."""
    svc = DeviceService()
    svc._pos_x = pos_x
    svc._pos_y = pos_y
    svc._tool_state = tool_state
    mock_dev = MagicMock()
    mock_dev.pressure = 8.5
    mock_dev.clearance = 1.0
    mock_dev.tool_up = True
    mock_dev.move_mm_cmd.return_value = [b"G01X0F10"]
    mock_dev.send_receive_command.return_value = None
    mock_dev.dev.timeout = 1
    mock_dev.dev.readline.return_value = b"<Idle|MPos:0,0,0>\r\n"
    svc._device = mock_dev
    return svc


def _sent(svc):
    """All lines the service sent, in order, whichever send path it used."""
    out = []
    for c in svc._device.mock_calls:
        if c[0] == "send_receive_command":
            out.extend(c.args[0])
        elif c[0] == "dev.write" and c.args[0] != b"?":
            out.append(c.args[0].rstrip(b"\n"))
    return out


def test_jog_updates_position():
    svc = _make_svc(pos_x=5.0, pos_y=3.0)
    svc.jog(2.0, -1.0)
    assert svc._pos_x == 7.0
    assert svc._pos_y == 2.0
    svc._device.move_mm_cmd.assert_called_once_with(2.0, 7.0)


def test_jog_clamps_x_to_zero_but_y_is_endless():
    svc = _make_svc(pos_x=2.0, pos_y=3.0)
    svc.jog(-10.0, -10.0)
    assert svc._pos_x == 0.0
    assert svc._pos_y == -7.0          # mat axis: no limit, Home zeroes it
    svc._device.move_mm_cmd.assert_called_once_with(-7.0, 0.0)


def test_jog_stops_x_before_the_end_stop():
    # carriage travel home -> end stop is 345 mm (measured); jogging stops at 343 mm
    svc = _make_svc(pos_x=340.0, pos_y=0.0)
    svc.jog(10.0, 0.0)
    assert svc._pos_x == 343.0
    svc._device.move_mm_cmd.assert_called_once_with(0.0, 343.0)


def test_move_to_absolute_position():
    svc = _make_svc(pos_x=5.0, pos_y=3.0, tool_state="pen")
    svc.move_to(120.5, -40.0)
    assert (svc._pos_x, svc._pos_y, svc._tool_state) == (120.5, -40.0, "up")
    svc._device.move_mm_cmd.assert_called_once_with(-40.0, 120.5)


def test_move_to_rejects_positions_out_of_range():
    import pytest
    svc = _make_svc()
    with pytest.raises(ValueError, match="X muss"):
        svc.move_to(344.0, 0.0)
    with pytest.raises(ValueError, match="X muss"):
        svc.move_to(-1.0, 0.0)
    with pytest.raises(ValueError, match="Y muss"):
        svc.move_to(10.0, 900.0)
    svc._device.move_mm_cmd.assert_not_called()


def test_jog_sets_tool_state_up():
    svc = _make_svc(tool_state="pen")
    svc.jog(1.0, 0.0)
    assert svc._tool_state == "up"


def test_home_resets_position():
    svc = _make_svc(pos_x=10.0, pos_y=20.0, tool_state="blade")
    with patch("studio.backend.device_service.time.sleep"):
        svc.home()
    assert _sent(svc) == [b"$H"]
    assert svc._pos_x == 0.0
    assert svc._pos_y == 0.0
    assert svc._tool_state == "up"


def test_set_tool_up_raises_to_z0():
    svc = _make_svc(tool_state="pen")
    svc._device.tool_up = False
    svc.set_tool("up")
    assert _sent(svc) == [b"G01Z0F10"]
    assert svc._tool_state == "up"
    assert svc._device.tool_up is True


def test_set_tool_pen_raises_switches_to_T0_and_lowers():
    """Pen is T0 (T2 does not exist and hangs the firmware)."""
    svc = _make_svc()
    svc.set_tool("pen")
    assert _sent(svc) == [b"G01Z0F10", b"T0", b"G01Z-8.500000F10"]
    assert svc._tool_state == "pen"
    assert svc._device.tool_up is False


def test_set_tool_blade_selects_T1_and_lowers():
    svc = _make_svc()
    svc.set_tool("blade")
    assert _sent(svc) == [b"T1", b"G01Z-8.500000F10"]
    assert svc._tool_state == "blade"
    assert svc._device.tool_up is False


def test_set_tool_never_sends_T2():
    for action in ("up", "pen", "blade"):
        svc = _make_svc()
        svc.set_tool(action)
        assert b"T2" not in _sent(svc)


def test_set_tool_rejects_unknown_action():
    svc = _make_svc()
    with pytest.raises(ValueError):
        svc.set_tool("laser")


def test_reset_position():
    svc = _make_svc(pos_x=15.0, pos_y=25.0)
    svc.reset_position()
    assert svc._pos_x == 0.0
    assert svc._pos_y == 0.0


# ── Endpoint tests ────────────────────────────────────────────────────────────

def test_jog_not_connected():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.is_connected.return_value = False
        mock_get.return_value = svc
        response = client.post("/api/device/jog", json={"dx_mm": 1.0, "dy_mm": 0.0})
    assert response.status_code == 409


def test_jog_connected_calls_service():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.is_connected.return_value = True
        svc.get_position.return_value = {"x_mm": 1.0, "y_mm": 0.0, "tool_state": "up"}
        mock_get.return_value = svc
        response = client.post("/api/device/jog", json={"dx_mm": 1.0, "dy_mm": 0.0})
    assert response.status_code == 200
    svc.jog.assert_called_once_with(1.0, 0.0)


def test_home_not_connected():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.is_connected.return_value = False
        mock_get.return_value = svc
        response = client.post("/api/device/home")
    assert response.status_code == 409


def test_tool_invalid_action():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.is_connected.return_value = True
        mock_get.return_value = svc
        response = client.post("/api/device/tool", json={"action": "invalid"})
    assert response.status_code == 422


def test_tool_valid_action():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.is_connected.return_value = True
        svc.get_position.return_value = {"x_mm": 0.0, "y_mm": 0.0, "tool_state": "pen"}
        mock_get.return_value = svc
        response = client.post("/api/device/tool", json={"action": "pen"})
    assert response.status_code == 200
    svc.set_tool.assert_called_once_with("pen")


def test_get_position():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.get_position.return_value = {"x_mm": 5.0, "y_mm": 10.0, "tool_state": "pen"}
        mock_get.return_value = svc
        response = client.get("/api/device/position")
    assert response.status_code == 200
    data = response.json()
    assert data["x_mm"] == 5.0
    assert data["y_mm"] == 10.0
    assert data["tool_state"] == "pen"


def test_reset_position_endpoint():
    with patch("studio.backend.routers.device.get_device_service") as mock_get:
        svc = MagicMock()
        svc.get_position.return_value = {"x_mm": 0.0, "y_mm": 0.0, "tool_state": "up"}
        mock_get.return_value = svc
        response = client.post("/api/device/reset-position")
    assert response.status_code == 200
    svc.reset_position.assert_called_once()
