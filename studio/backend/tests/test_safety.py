"""Tests for job cancellation, port serialization and live device status."""
import io
import threading
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from cutcutgo.Cutcutgo import CricutMaker, JobCancelled, split_long_moves
from studio.backend.device_service import (
    DeviceBusyError,
    DeviceService,
    parse_grbl_status,
)
from studio.backend.main import app
from studio.backend.routers import job as job_router

client = TestClient(app)


def _service_with_mock_device() -> DeviceService:
    svc = DeviceService()
    dev = MagicMock()
    dev.pressure = 8.5
    dev.cancel_check = None
    dev.y_ref_job = False
    dev.dev.readline.return_value = b"<Idle|MPos:0,0,0>\r\n"
    svc._device = dev
    return svc


@pytest.fixture(autouse=True)
def _no_sleep():
    with patch("studio.backend.device_service.time.sleep"):
        yield


# ── driver ────────────────────────────────────────────────────────────────────

def _bare_driver() -> CricutMaker:
    drv = CricutMaker.__new__(CricutMaker)
    drv.log = io.StringIO()
    drv.progress_cb = None
    drv.dev = MagicMock()
    drv.cancel_check = None
    drv.commands = None
    return drv


def test_driver_stops_before_next_command_when_cancelled():
    drv = _bare_driver()
    drv.dev.readline.return_value = b"ok\r\n"
    sent = []
    drv.dev.write.side_effect = lambda data: sent.append(data)
    drv.cancel_check = lambda: len(sent) >= 2  # cancel after two commands

    with pytest.raises(JobCancelled):
        drv.send_receive_command([b"G1X1", b"G1X2", b"G1X3", b"G1X4"])

    assert sent == [b"G1X1\n", b"G1X2\n"]


def test_driver_without_cancel_check_sends_everything():
    drv = _bare_driver()
    drv.dev.readline.return_value = b"ok\r\n"
    drv.send_receive_command([b"G1X1", b"G1X2"])
    assert drv.dev.write.call_count == 2


# ── run_job ───────────────────────────────────────────────────────────────────

def test_run_job_cancel_raises_tool_and_releases_port():
    svc = _service_with_mock_device()
    dev = svc._device
    cancel = threading.Event()

    def job(d):
        assert d.cancel_check is not None
        raise JobCancelled()

    with pytest.raises(JobCancelled):
        svc.run_job(job, cancel)

    written = [c.args[0] for c in dev.dev.write.call_args_list]
    assert b"\x18" not in written and b"!" not in written  # no reset commands
    assert b"G01Z0F10\n" in written          # tool raised after the cancel
    assert dev.cancel_check is None
    assert dev.tool_up is True
    assert svc._tool_state == "up"
    assert svc._lock.acquire(blocking=False)  # lock was released
    svc._lock.release()


def test_run_job_returns_result_and_clears_hook():
    svc = _service_with_mock_device()
    assert svc.run_job(lambda d: {"ok": 1}, threading.Event()) == {"ok": 1}
    assert svc._device.cancel_check is None


def test_run_job_cancel_event_reaches_driver_hook():
    svc = _service_with_mock_device()
    cancel = threading.Event()
    seen = {}

    def job(d):
        seen["before"] = d.cancel_check()
        cancel.set()
        seen["after"] = d.cancel_check()

    with pytest.raises(JobCancelled):    # cancel set during the job is honoured
        svc.run_job(job, cancel)
    assert seen == {"before": False, "after": True}


def test_run_job_waits_until_machine_is_idle():
    """'ok' only means queued: the job is done when GRBL reports Idle."""
    svc = _service_with_mock_device()
    svc._device.dev.readline.side_effect = [
        b"<Run|MPos:1,0,0>\r\n", b"<Run|MPos:5,0,0>\r\n", b"<Idle|MPos:9,0,0>\r\n",
    ]
    assert svc.run_job(lambda d: "done", threading.Event()) == "done"
    queries = [c for c in svc._device.dev.write.call_args_list if c.args[0] == b"?"]
    assert len(queries) == 3


def test_cancel_while_machine_still_moving_never_resets_the_firmware():
    svc = _service_with_mock_device()
    cancel = threading.Event()
    states = iter([b"<Run|MPos:1,0,0>\r\n", b"<Run|MPos:2,0,0>\r\n"])

    def readline():
        cancel.set()                     # user presses Cancel during the move
        return next(states, b"ok\r\n")

    svc._device.dev.readline.side_effect = readline
    with pytest.raises(JobCancelled):
        svc.run_job(lambda d: None, cancel)

    written = [c.args[0] for c in svc._device.dev.write.call_args_list]
    # Ctrl-X / feed hold / unlock put the firmware into a red-LED error state.
    for forbidden in (b"!", b"\x18", b"~", b"$X\n"):
        assert forbidden not in written
    assert b"G01Z0F10\n" in written
    assert svc._tool_state == "up"
    assert svc._lock.acquire(blocking=False)
    svc._lock.release()


def test_wait_gives_up_when_firmware_stays_silent():
    svc = _service_with_mock_device()
    svc._device.dev.readline.return_value = b""
    assert svc.run_job(lambda d: "done", threading.Event()) == "done"


def test_wait_stops_on_alarm():
    svc = _service_with_mock_device()
    svc._device.dev.readline.return_value = b"<Alarm|MPos:0,0,0>\r\n"
    assert svc.run_job(lambda d: "done", threading.Event()) == "done"


# ── serialization ─────────────────────────────────────────────────────────────

def test_operations_rejected_while_job_owns_port():
    svc = _service_with_mock_device()

    def job(d):
        with pytest.raises(DeviceBusyError):
            svc.jog(1.0, 1.0)
        with pytest.raises(DeviceBusyError):
            svc.home()
        with pytest.raises(DeviceBusyError):
            svc.set_tool("up")
        with pytest.raises(DeviceBusyError):
            svc.send_raw("?")
        with pytest.raises(DeviceBusyError):
            svc.disconnect()
        with pytest.raises(DeviceBusyError):
            svc.run_job(lambda d2: None, threading.Event())
        # nothing was written to the port by the rejected calls
        d.dev.write.assert_not_called()

    svc.run_job(job, threading.Event())


def test_status_is_moving_without_touching_port_while_busy():
    svc = _service_with_mock_device()

    def job(d):
        assert svc.status() == "moving"
        d.dev.write.assert_not_called()

    svc.run_job(job, threading.Event())


# ── live status ───────────────────────────────────────────────────────────────

@pytest.mark.parametrize("line,expected", [
    (b"<Idle|MPos:0.000,0.000,0.000|FS:0,0>\r\n", "ready"),
    (b"<Idle24835|MPos:0.000,0.000,0.000|F:0|Pn:P>", "ready"),
    (b"<Run|MPos:1.0,2.0,0.0|FS:100,0>", "moving"),
    (b"<Jog|MPos:1.0,2.0,0.0>", "moving"),
    (b"<Home|MPos:1.0,2.0,0.0>", "moving"),
    (b"<Hold:0|MPos:1.0,2.0,0.0>", "moving"),
    (b"<Alarm|MPos:0,0,0>", "error"),
    (b"ok\r\n", "unknown"),
    (b"", "unknown"),
    (b"<Weird|MPos:0,0,0>", "unknown"),
])
def test_parse_grbl_status(line, expected):
    assert parse_grbl_status(line) == expected


def test_status_queries_grbl():
    svc = _service_with_mock_device()
    svc._device.dev.timeout = 5
    svc._device.dev.readline.return_value = b"<Idle|MPos:0,0,0>\r\n"
    assert svc.status() == "ready"
    svc._device.dev.write.assert_called_with(b"?")
    assert svc._device.dev.timeout == 5  # restored


def test_status_skips_stale_ok_line():
    svc = _service_with_mock_device()
    svc._device.dev.readline.side_effect = [b"ok\r\n", b"<Run|MPos:0,0,0>\r\n"]
    assert svc.status() == "moving"


def test_status_unknown_on_silence():
    svc = _service_with_mock_device()
    svc._device.dev.readline.return_value = b""
    assert svc.status() == "unknown"


def test_status_error_on_io_failure():
    svc = _service_with_mock_device()
    svc._device.dev.write.side_effect = OSError("port gone")
    assert svc.status() == "error"
    assert svc._lock.acquire(blocking=False)
    svc._lock.release()


def test_status_not_found_without_device():
    assert DeviceService().status() == "not_found"


# ── endpoints ─────────────────────────────────────────────────────────────────

JOB = {"paths": [[[0.0, 0.0], [10.0, 0.0]]], "settings": {"tool": "pen"}}


def _connected_svc(run_job_side_effect=None, run_job_return=None):
    svc = MagicMock()
    svc.is_connected.return_value = True
    svc.run_job.side_effect = run_job_side_effect
    svc.run_job.return_value = run_job_return
    return svc


def test_send_reports_cancelled_job():
    svc = _connected_svc(run_job_side_effect=JobCancelled())
    with patch("studio.backend.routers.job.get_device_service", return_value=svc):
        r = client.post("/api/job/send", json=JOB)
    assert r.status_code == 200
    body = r.json()
    assert body["success"] is False and body["cancelled"] is True
    assert not job_router._job_guard.locked()


def test_send_busy_device_is_409_and_releases_guard():
    svc = _connected_svc(run_job_side_effect=DeviceBusyError("busy"))
    with patch("studio.backend.routers.job.get_device_service", return_value=svc):
        r = client.post("/api/job/send", json=JOB)
    assert r.status_code == 409
    assert not job_router._job_guard.locked()


def test_second_send_while_job_runs_is_409_and_keeps_cancel_state():
    svc = _connected_svc(run_job_return={"bbox": {}})
    assert job_router._job_guard.acquire(blocking=False)
    try:
        job_router._cancel_event.set()
        with patch("studio.backend.routers.job.get_device_service", return_value=svc):
            r = client.post("/api/job/send", json=JOB)
        assert r.status_code == 409
        assert job_router._cancel_event.is_set()   # running job's cancel not wiped
        assert job_router._job_guard.locked()      # running job's guard not released
        svc.run_job.assert_not_called()
    finally:
        job_router._job_guard.release()
        job_router._cancel_event.clear()


def test_cancel_without_running_job_does_not_arm_event():
    job_router._cancel_event.clear()
    r = client.post("/api/job/cancel")
    assert r.json() == {"cancelled": True, "job_running": False}
    assert not job_router._cancel_event.is_set()


def test_cancel_with_running_job_sets_event():
    assert job_router._job_guard.acquire(blocking=False)
    try:
        r = client.post("/api/job/cancel")
        assert r.json()["job_running"] is True
        assert job_router._cancel_event.is_set()
    finally:
        job_router._job_guard.release()
        job_router._cancel_event.clear()


def test_jog_endpoint_maps_busy_to_409():
    svc = MagicMock()
    svc.is_connected.return_value = True
    svc.jog.side_effect = DeviceBusyError("busy")
    with patch("studio.backend.routers.device.get_device_service", return_value=svc):
        r = client.post("/api/device/jog", json={"dx_mm": 1.0, "dy_mm": 0.0})
    assert r.status_code == 409


# ── move splitting ────────────────────────────────────────────────────────────

def _xy(cmd):
    import re
    m = re.match(rb"G01X(-?[\d.]+)Y(-?[\d.]+)F10$", cmd)
    return float(m.group(1)), float(m.group(2))


def test_split_long_move_into_collinear_pieces_ending_exactly():
    cmds = [b"G01X0.000000Y0.000000F10", b"G01X10.000000Y0.000000F10"]
    out = split_long_moves(cmds, 2.0)
    assert out[0] == cmds[0]               # first move untouched
    assert out[-1] == cmds[-1]             # exact end point kept
    pts = [_xy(c) for c in out]
    assert len(pts) == 1 + 5
    assert all(abs(y) < 1e-9 for _, y in pts)
    steps = [b[0] - a[0] for a, b in zip(pts, pts[1:])]
    assert all(abs(st - 2.0) < 1e-6 for st in steps)


def test_split_diagonal_pieces_not_longer_than_limit_and_on_the_line():
    cmds = [b"G01X0.000000Y0.000000F10", b"G01X30.000000Y40.000000F10"]
    pts = [_xy(c) for c in split_long_moves(cmds, 2.0)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        assert ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 <= 2.0 + 1e-6
    for x, y in pts:
        assert abs(y - x * 4 / 3) < 1e-4


def test_split_leaves_short_moves_z_moves_and_first_move_alone():
    cmds = [
        b"G01X100.000000Y100.000000F10",   # first XY move: start unknown
        b"G01Z-8.500000F10",
        b"G01X101.000000Y100.000000F10",   # 1 mm, below limit
        b"G01Z0F10",
    ]
    assert split_long_moves(cmds, 2.0) == cmds


def test_split_disabled():
    cmds = [b"G01X0.000000Y0.000000F10", b"G01X50.000000Y0.000000F10"]
    assert split_long_moves(cmds, None) == cmds
    assert split_long_moves(cmds, 0) == cmds


def test_split_bounds_planner_queue_for_a_rectangle():
    """A 40x30 mm rectangle: every edge is cut into pieces, none above 2 mm."""
    corners = [(10, 10), (50, 10), (50, 40), (10, 40), (10, 10)]
    cmds = [b"G01X%fY%fF10" % c for c in corners]
    pts = [_xy(c) for c in split_long_moves(cmds, 2.0)]
    longest = max(((b[0]-a[0])**2 + (b[1]-a[1])**2) ** 0.5
                  for a, b in list(zip(pts, pts[1:]))[1:])
    assert longest <= 2.0 + 1e-6
    assert pts[-1] == (10.0, 10.0)


# ── mat load / eject ──────────────────────────────────────────────────────────
#
# Firmware facts these tests encode (hardware finding 2026-12-25): the firmware
# does not track Y; '$H' at job start makes the mat's current position Y=0 and a
# job ends with G01Y0, i.e. back where the mat was at job start.

def _written(svc):
    return [c.args[0] for c in svc._device.dev.write.call_args_list]


def _y_cmds(svc):
    return [w for w in _written(svc) if w.startswith(b"G01Y")]


def test_mat_load_pulls_in_by_load_mm_after_raising_the_tool():
    svc = _service_with_mock_device()
    svc.mat_move("load", 10.0)
    w = _written(svc)
    assert w.index(b"G01Z0F10\n") < w.index(b"G01Y10.000000F10\n")
    pos = svc.get_position()
    assert pos["mat_state"] == "loaded" and pos["mat_feed_mm"] == 10.0
    assert svc._tool_state == "up"


def test_mat_load_twice_does_not_feed_twice():
    svc = _service_with_mock_device()
    svc.mat_move("load", 10.0)
    svc.mat_move("load", 10.0)
    assert _y_cmds(svc) == [b"G01Y10.000000F10\n"]


def test_mat_eject_moves_back_by_the_loaded_distance():
    svc = _service_with_mock_device()
    svc.mat_move("load", 12.0)
    svc.mat_move("eject", 10.0)            # the field value must not matter here
    assert _y_cmds(svc) == [b"G01Y12.000000F10\n", b"G01Y0.000000F10\n"]
    pos = svc.get_position()
    assert pos["mat_state"] == "out" and pos["mat_feed_mm"] == 0.0


def test_load_and_eject_cycles_do_not_drift():
    svc = _service_with_mock_device()
    for _ in range(3):
        svc.mat_move("load", 10.0)
        svc.mat_move("eject")
    assert svc._pos_y == 0.0
    assert set(_y_cmds(svc)) == {b"G01Y10.000000F10\n", b"G01Y0.000000F10\n"}


def test_mat_stays_loaded_after_a_job_and_can_be_ejected():
    """Regression: after the job the app offered only 'load' and eject did nothing."""
    svc = _service_with_mock_device()
    svc.mat_move("load", 10.0)
    svc.run_job(lambda d: None, threading.Event())   # job ends with G01Y0 = start
    pos = svc.get_position()
    assert pos["mat_state"] == "loaded" and pos["mat_feed_mm"] == 10.0
    assert svc._pos_y == 0.0                         # new Y=0 is the loaded position
    svc._device.dev.write.reset_mock()
    svc.mat_move("eject")
    assert _y_cmds(svc) == [b"G01Y-10.000000F10\n"]  # really moves the mat out
    assert svc.get_position()["mat_state"] == "out"


def test_eject_always_moves_even_when_state_is_unknown_or_out():
    for state in ("unknown", "out"):
        svc = _service_with_mock_device()
        svc._mat_state = state
        svc.mat_move("eject", 10.0)
        assert _y_cmds(svc) == [b"G01Y-10.000000F10\n"], state


def test_mat_move_waits_until_machine_is_idle():
    svc = _service_with_mock_device()
    svc._device.dev.readline.side_effect = [
        b"ok\r\n", b"ok\r\n",
        b"<Run|MPos:0,0,0>\r\n", b"<Idle|MPos:0,0,0>\r\n",
    ]
    svc.mat_move("load", 10.0)
    assert len([w for w in _written(svc) if w == b"?"]) == 2


@pytest.mark.parametrize("bad", [0, -1, 51])
def test_mat_move_rejects_unreasonable_distance(bad):
    svc = _service_with_mock_device()
    with pytest.raises(ValueError):
        svc.mat_move("load", bad)
    svc._device.dev.write.assert_not_called()


def test_mat_move_rejects_unknown_action():
    svc = _service_with_mock_device()
    with pytest.raises(ValueError):
        svc.mat_move("push")


def test_mat_move_rejected_while_job_runs():
    svc = _service_with_mock_device()

    def job(d):
        with pytest.raises(DeviceBusyError):
            svc.mat_move("eject")
        d.dev.write.assert_not_called()

    svc.run_job(job, threading.Event())


def test_cancel_after_reference_returns_mat_to_pre_job_position():
    svc = _service_with_mock_device()
    svc.mat_move("load", 10.0)
    svc._device.dev.write.reset_mock()

    def job(d):
        d.y_ref_job = True                   # setup() has sent '$H'
        raise JobCancelled()

    with pytest.raises(JobCancelled):
        svc.run_job(job, threading.Event())
    w = _written(svc)
    assert w.index(b"G01Z0F10\n") < w.index(b"G01Y0F10\n")   # tool up, then back
    assert svc.get_position()["mat_state"] == "loaded"          # state kept
    assert svc._pos_y == 0.0


def test_cancel_before_reference_does_not_move_y():
    svc = _service_with_mock_device()
    svc.mat_move("load", 10.0)
    svc._device.dev.write.reset_mock()

    def job(d):
        raise JobCancelled()                 # '$H' never ran: Y untouched

    with pytest.raises(JobCancelled):
        svc.run_job(job, threading.Event())
    assert _y_cmds(svc) == []
    assert svc._pos_y == 10.0
    assert svc.get_position()["mat_state"] == "loaded"


# ── job geometry follows the loaded mat ───────────────────────────────────────

def _plot_offset(mat_feed_mm, tool="blade", y_offset=5.0):
    from studio.backend.models import CutJob
    job = CutJob(paths=[[[0.0, 0.0], [10.0, 0.0]]],
                 settings={"tool": tool, "x_offset": 2.0, "y_offset": y_offset})
    dev = MagicMock()
    job_router._stream_to_device(dev, job, [[(0.0, 0.0), (10.0, 0.0)]], False, mat_feed_mm)
    return dev.plot.call_args.kwargs["offset"]


def test_job_is_shifted_back_by_the_loaded_distance():
    assert _plot_offset(0.0) == (2.0, 5.0 + 44.0)
    assert _plot_offset(10.0) == (2.0, 5.0 + 44.0 - 10.0)
    assert _plot_offset(10.0, tool="pen") == (2.0 + 38.0, 5.0 + 44.0 - 10.0)


def test_run_cut_job_passes_the_loaded_distance_to_the_plot():
    svc = _service_with_mock_device()
    svc.mat_move("load", 10.0)
    from studio.backend.models import CutJob
    job = CutJob(paths=[[[0.0, 0.0], [10.0, 0.0]]], settings={"tool": "blade"})
    with patch("studio.backend.routers.job.get_device_service", return_value=svc):
        job_router._run_cut_job(job, dry_run=False)
    assert svc._device.plot.call_args.kwargs["offset"][1] == 44.0 - 10.0


# ── endpoints ─────────────────────────────────────────────────────────────────

def test_mat_endpoint_calls_service():
    svc = MagicMock()
    svc.is_connected.return_value = True
    svc.get_position.return_value = {
        "x_mm": 0.0, "y_mm": 10.0, "tool_state": "up",
        "mat_state": "loaded", "mat_feed_mm": 12.0}
    with patch("studio.backend.routers.device.get_device_service", return_value=svc):
        r = client.post("/api/device/mat", json={"action": "load", "load_mm": 12})
    assert r.status_code == 200
    assert r.json()["mat_state"] == "loaded" and r.json()["mat_feed_mm"] == 12.0
    svc.mat_move.assert_called_once_with("load", 12.0)


def test_mat_endpoint_validation_and_busy():
    svc = MagicMock()
    svc.is_connected.return_value = True
    with patch("studio.backend.routers.device.get_device_service", return_value=svc):
        assert client.post("/api/device/mat", json={"action": "push"}).status_code == 422
        assert client.post("/api/device/mat", json={"action": "load", "load_mm": 500}).status_code == 422
        svc.mat_move.side_effect = DeviceBusyError("busy")
        assert client.post("/api/device/mat", json={"action": "eject"}).status_code == 409
    svc.is_connected.return_value = False
    with patch("studio.backend.routers.device.get_device_service", return_value=svc):
        assert client.post("/api/device/mat", json={"action": "eject"}).status_code == 409


# ── motion (listening) test ───────────────────────────────────────────────────

import re as _re
from studio.backend.motion_test import build_motion_test, MAX_COMMANDS


def _deltas(cmds):
    out = []
    for c in cmds:
        x = _re.search(rb"X(-?[\d.]+)", c)
        y = _re.search(rb"Y(-?[\d.]+)", c)
        out.append((float(x.group(1)) if x else 0.0, float(y.group(1)) if y else 0.0))
    return out


@pytest.mark.parametrize("pattern", ["x", "y", "diagonal", "stairs"])
def test_motion_test_returns_to_start_and_uses_requested_feed(pattern):
    cmds = build_motion_test(pattern, 60.0, 30.0, 2500, 0.5, 2)
    sx, sy = map(sum, zip(*_deltas(cmds)))
    assert abs(sx) < 1e-6 and abs(sy) < 1e-6
    assert all(c.startswith(b"G01") and c.endswith(b"F2500") for c in cmds)


def test_x_and_y_patterns_move_a_single_axis_only():
    for c in build_motion_test("x", 60, 30, 1500, 0.5, 1):
        assert b"Y" not in c
    for c in build_motion_test("y", 60, 30, 1500, 0.5, 1):
        assert b"X" not in c


def test_diagonal_is_one_coupled_move_each_way():
    cmds = build_motion_test("diagonal", 60, 30, 1500, 0.5, 1)
    assert len(cmds) == 2 and all(b"X" in c and b"Y" in c for c in cmds)


def test_stairs_are_single_axis_moves_no_larger_than_the_step():
    cmds = build_motion_test("stairs", 60, 30, 1500, 0.5, 1)
    assert all((b"X" in c) != (b"Y" in c) for c in cmds)         # never coupled
    assert max(abs(v) for d in _deltas(cmds) for v in d) <= 0.5 + 1e-6
    forward = _deltas(cmds)[: len(cmds) // 2]
    assert abs(sum(d[0] for d in forward) - 60) < 1e-6
    assert abs(sum(d[1] for d in forward) - 30) < 1e-6


def test_motion_test_rejects_bad_input():
    with pytest.raises(ValueError):
        build_motion_test("zigzag", 60, 30, 1500, 0.5, 1)
    with pytest.raises(ValueError):
        build_motion_test("stairs", 120, 60, 1500, 0.1, 5)       # too many commands
    assert MAX_COMMANDS == 5000


def test_run_motion_test_homes_first_and_always_restores_absolute_mode():
    svc = _service_with_mock_device()
    cmds = build_motion_test("diagonal", 60, 30, 1500, 0.5, 1)
    svc.run_motion_test(cmds, threading.Event())
    sent = [c.args[0] for c in svc._device.send_receive_command.call_args_list]
    assert sent == [[b"$H"], [b"G91"], cmds]          # home, relative mode, moves
    assert _written(svc).count(b"G90\n") == 1       # absolute mode restored last
    assert svc._pos_x == 0.0 and svc._tool_state == "up"


def test_run_motion_test_restores_g90_and_raises_tool_after_cancel():
    svc = _service_with_mock_device()
    cancel = threading.Event()
    real = svc._device.send_receive_command

    def cancelled(cmds, *a, **k):
        if cmds != [b"$H"] and cmds != [b"G91"]:
            raise JobCancelled()

    svc._device.send_receive_command.side_effect = cancelled
    with pytest.raises(JobCancelled):
        svc.run_motion_test([b"G01X1F1500"], cancel)
    w = _written(svc)
    assert b"G90\n" in w and b"G01Z0F10\n" in w
    assert svc._lock.acquire(blocking=False)
    svc._lock.release()


def test_run_motion_test_rejected_while_busy():
    svc = _service_with_mock_device()

    def job(d):
        with pytest.raises(DeviceBusyError):
            svc.run_motion_test([b"G01X1F1500"], threading.Event())

    svc.run_job(job, threading.Event())


def test_motion_test_endpoint_runs_and_reports_cancel():
    svc = MagicMock()
    svc.is_connected.return_value = True
    with patch("studio.backend.routers.job.get_device_service", return_value=svc):
        r = client.post("/api/job/motion-test", json={"pattern": "stairs"})
        assert r.status_code == 200 and r.json()["success"] is True
        svc.run_motion_test.assert_called_once()
        svc.run_motion_test.side_effect = JobCancelled()
        r = client.post("/api/job/motion-test", json={"pattern": "diagonal"})
        assert r.json()["cancelled"] is True
    assert not job_router._job_guard.locked()


def test_motion_test_endpoint_validation_and_guard():
    svc = MagicMock()
    svc.is_connected.return_value = True
    with patch("studio.backend.routers.job.get_device_service", return_value=svc):
        assert client.post("/api/job/motion-test", json={"pattern": "zigzag"}).status_code == 422
        assert client.post("/api/job/motion-test", json={"feed": 100}).status_code == 422
        assert job_router._job_guard.acquire(blocking=False)
        try:
            assert client.post("/api/job/motion-test", json={}).status_code == 409
        finally:
            job_router._job_guard.release()
    svc.is_connected.return_value = False
    with patch("studio.backend.routers.job.get_device_service", return_value=svc):
        assert client.post("/api/job/motion-test", json={}).status_code == 409


def test_send_raw_logs_device_replies():
    svc = _service_with_mock_device()
    svc._device.dev.readline.side_effect = [
        b"[VER:1.1h.26122701:]\r\n", b"[OPT:V,15,128]\r\n", b"ok\r\n", b"never read\r\n",
    ]
    svc.send_raw("$I")
    log = svc.get_log()
    assert any(line.endswith("$I") for line in log)
    assert any(line.endswith("<  [VER:1.1h.26122701:]") for line in log)
    assert any(line.endswith("<  ok") for line in log)
    assert not any("never read" in line for line in log)


# ── clip area = paper area of the active tool ─────────────────────────────────

def _plot_clip(tool, mat_feed_mm=0.0, w=304.8, h=304.8):
    from studio.backend.models import CutJob
    job = CutJob(paths=[[[0.0, 0.0], [10.0, 0.0]]],
                 settings={"tool": tool, "media_width_mm": w, "media_height_mm": h})
    dev = MagicMock()
    dev.hardware = {"name": "Cricut_Maker1", "width_mm": 206}
    job_router._stream_to_device(dev, job, [[(0.0, 0.0), (10.0, 0.0)]], False, mat_feed_mm)
    kw = dev.plot.call_args.kwargs
    return dev.hardware["width_mm"], kw["mediawidth"], kw["mediaheight"]


def test_pen_can_use_the_full_11_5_inch_width():
    hw, mw, mh = _plot_clip("pen")
    assert hw == mw == pytest.approx(38.0 + 292.1)   # was 206: pen stopped at 168 mm
    assert mh == pytest.approx(44.0 + 304.8)         # whole 12 inch mat height


def test_blade_clip_and_mat_feed():
    hw, mw, mh = _plot_clip("blade", mat_feed_mm=10.0, h=609.6)
    assert mw == pytest.approx(292.1)
    assert mh == pytest.approx(44.0 - 10.0 + 609.6)


def test_driver_clips_pen_line_at_the_new_width_not_at_206():
    """Real driver: a pen line from paper x=150 to x=250 is drawn, not cut at 168."""
    from studio.backend.models import CutJob
    drv = _bare_driver()
    drv.hardware = {"name": "Cricut_Maker1", "width_mm": 206}
    drv.leftaligned = True
    drv.dev.readline.return_value = b"ok\r\n"
    sent = []
    drv.send_receive_command = lambda cmds, *a, **k: sent.extend(cmds)
    job = CutJob(paths=[[[150.0, 10.0], [250.0, 10.0]]], settings={"tool": "pen"})
    job_router._stream_to_device(drv, job, [[(150.0, 10.0), (250.0, 10.0)]], False, 0.0)
    xs = [float(c.split(b"X")[1].split(b"Y")[0]) for c in sent if c.startswith(b"G01X")]
    assert max(xs) == pytest.approx(288.0)            # 250 + 38 pen offset
