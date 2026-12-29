from __future__ import annotations
import sys
import time
import threading
import datetime
import re
from collections import deque
from contextlib import contextmanager
from pathlib import Path

_REPO_ROOT = Path(__file__).parent.parent.parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from cutcutgo.Cutcutgo import CricutMaker, JobCancelled  # type: ignore[import]

from studio.backend.serial_log import SerialTranscript
from studio.backend import grbl_protocol as gp


# How far 'load' pulls the mat in so it sits under the feed rollers.
#
# The firmware does not really track Y (MPos stays 0). '$H', which every job
# starts with, makes the mat's current position the new Y=0, and a job ends with
# G01Y0, i.e. back where the mat was at job start. So a mat loaded by the app
# stays loaded after a job, and the job geometry is relative to the loaded
# position: the job must be shifted back by the loaded distance (mat_feed_mm()).
MAT_LOAD_MM = 10.0


class DeviceBusyError(RuntimeError):
    """Raised when another operation (job, jog, home, ...) owns the serial port."""


_GRBL_STATE_MAP = {
    "idle": "ready",
    "run": "moving",
    "jog": "moving",
    "home": "moving",
    "hold": "moving",
    "alarm": "error",
}


def parse_grbl_status(line: bytes) -> str:
    """Map a GRBL '?' report such as b'<Idle|MPos:0,0,0|...>' to an app status.

    Returns 'unknown' when the line is not a status report.
    """
    m = re.search(rb"<\s*([A-Za-z]+)", line)
    if not m:
        return "unknown"
    return _GRBL_STATE_MAP.get(m.group(1).decode("ascii").lower(), "unknown")


class DeviceService:
    """Thread-safe singleton wrapper around CricutMaker.

    Notes on CricutMaker API:
    - __init__ raises ValueError if no device is found (not RuntimeError)
    - status() returns 'ready' | 'moving' | 'unloaded'
    - get_version() returns the firmware version string
    - There is no close() method; the serial port is self._device.dev (a Serial object)
    - The port name is captured from the Serial object after connection
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._device: CricutMaker | None = None
        self.port: str | None = None
        self._pos_x: float = 0.0
        self._pos_y: float = 0.0
        self._tool_state: str = "up"
        self._mat_state: str = "unknown"   # "out" | "loaded" | "unknown"
        self._mat_feed_mm: float = 0.0     # how far the app pulled the mat in
        self.speed_override: float | None = None   # $VF test factor from the service view (1.5.0+)
        self._enc: tuple[float, float] | None = None   # live encoder position (1.3.0+ '?' report)
        self._buttons: str | None = None   # buttons held down (1.3.0+), None on older firmware
        self._cmd_log: deque[str] = deque(maxlen=1000)
        self.transcript_path: str | None = None   # serial transcript file of this connection
        self.firmware: dict | None = None         # parsed $I reply, see grbl_protocol.parse_version
        self.servo_settings: dict | None = None   # parsed $VG reply (servo firmware only)
        # Job analysis: when armed, the next job is recorded with $VT and $POS.
        self.joblog_armed: bool = False
        self.last_joblog: dict | None = None

    @contextmanager
    def _exclusive(self):
        """Own the serial port, or fail fast with DeviceBusyError.

        Every operation that writes to the device goes through this lock, so a
        running job and a jog/home/tool command can never interleave.
        """
        if not self._lock.acquire(blocking=False):
            raise DeviceBusyError("Device is busy with another operation")
        try:
            yield
        finally:
            self._lock.release()

    def run_job(self, fn, cancel_event: threading.Event):
        """Run fn(device) with exclusive port access and cancel support.

        GRBL acknowledges ('ok') a line as soon as it is queued in its planner,
        not when the move has run. So after fn() has streamed everything we keep
        the port and wait until the machine reports Idle; only then is the job
        done. A cancel, during streaming or while waiting, stops sending,
        lets the already queued moves finish and raises the tool before
        JobCancelled is re-raised to the caller.
        """
        with self._exclusive():
            d = self._device
            if d is None:
                raise RuntimeError("Device not connected")
            d.cancel_check = cancel_event.is_set
            d.y_ref_job = False
            self._log("--  job start")
            recording = self.joblog_armed and self.servo_firmware
            pos_before = None
            if recording:
                pos_before = self._joblog_start(d)
            try:
                result = fn(d)
                self._wait_until_idle(d, cancel_event)
                if recording:
                    recording = False
                    self._joblog_finish(d, pos_before, cancelled=False)
                # plot() ends with G01Y0: the mat is back where it was at job
                # start, so the mat state is unchanged and Y tracking restarts.
                self._pos_y = 0.0
                return result
            except JobCancelled:
                d.cancel_check = None
                self._stop_and_raise_tool(d)
                d.tool_up = True
                self._tool_state = "up"
                if recording:
                    recording = False
                    self._joblog_finish(d, pos_before, cancelled=True)
                raise
            finally:
                d.cancel_check = None

    def _log(self, text: str) -> None:
        ts = datetime.datetime.now().strftime("%H:%M:%S.%f")[:-3]
        self._cmd_log.append(f"{ts}  {text}")

    def _query_state(self, d: "CricutMaker", trace: bool = False) -> str:
        """Send GRBL '?' and return the parsed state (see parse_grbl_status).

        trace=True writes every raw reply to the command log (used while a job
        runs, to learn what the firmware reports during motion).
        """
        d.dev.reset_input_buffer()
        d.dev.write(b"?")
        prev = d.dev.timeout
        d.dev.timeout = 1
        try:
            for _ in range(3):
                line = d.dev.readline()
                if trace:
                    self._log(f"?> {line!r}")
                if not line:
                    break
                state = parse_grbl_status(line)
                if state != "unknown":
                    self._apply_mat_field(line)
                    return state
        finally:
            d.dev.timeout = prev
        return "unknown"

    def _apply_mat_field(self, line: bytes) -> None:
        """Take the mat state from a '?' report of firmware 1.1.0+.

        The firmware owns the mat state there (up/down button, '$MAT', power off
        all use it). A load or unload, also one done with the button, syncs
        G-code Y to 0, so the tracked Y restarts at 0 when the state changes.
        """
        enc = gp.parse_enc_field(line)
        self._enc = enc
        self._buttons = gp.parse_buttons(line) if enc is not None else None
        mat = gp.parse_mat_field(line)
        if mat is None:
            return
        state = "loaded" if mat["loaded"] else "out"
        feed = mat["feed_mm"] if mat["loaded"] else 0.0
        if state != self._mat_state or abs(feed - self._mat_feed_mm) > 1e-6:
            if self._mat_state != "unknown":
                self._log(f"--  mat state from firmware: {state} ({feed:g} mm)")
                self._pos_y = 0.0
            self._mat_state = state
            self._mat_feed_mm = feed

    @property
    def mat_firmware(self) -> bool:
        """Firmware keeps the mat state (1.1.0+): the app uses '$MAT'."""
        return bool(self.firmware) and gp.mat_supported(self.firmware.get("release"))

    def _wait_until_idle(
        self,
        d: "CricutMaker",
        cancel_event: threading.Event,
        timeout_s: float = 1800.0,
        poll_s: float = 0.25,
        max_silent_polls: int = 8,
    ) -> None:
        """Block until GRBL reports Idle. Raises JobCancelled on cancel.

        Gives up (returns) when GRBL reports an alarm, when it stays silent for
        max_silent_polls polls in a row, or after timeout_s, so a firmware that
        does not answer '?' cannot hang the job forever.
        """
        deadline = time.monotonic() + timeout_s
        silent = 0
        self._log("--  all commands sent, waiting for Idle")
        while time.monotonic() < deadline:
            if cancel_event.is_set():
                self._log("--  cancel seen while waiting")
                raise JobCancelled()
            state = self._query_state(d, trace=True)
            if state == "ready":
                return
            if state == "error":
                return
            silent = silent + 1 if state == "unknown" else 0
            if silent >= max_silent_polls:
                return
            time.sleep(poll_s)

    def _stop_and_raise_tool(self, d: "CricutMaker") -> None:
        """Stop feeding the machine and raise the tool, without any reset.

        Hardware finding (2026-12-25): '!' + Ctrl-X (+ '$X') puts the CutCutGo
        firmware into a red-LED error state that needs a power cycle, so no
        real-time or reset commands are used. Moves already queued in the
        planner finish; the tool-up command queues behind them and runs last.
        """
        self._cmd_log.append("--  CANCEL: stop sending, queue G01Z0F10")
        try:
            self._send_timed(d, [b"G01Z0F10"], timeout_s=60.0)
            if d.y_ref_job:
                # Y=0 is this job's start position: bring the mat back to where
                # it was before the job. Without a reference ('$H' not yet sent)
                # Y was not touched and must not be moved.
                self._send_timed(d, [b"G01Y0F10"], timeout_s=60.0)
                self._pos_y = 0.0
            self._wait_until_idle(d, threading.Event(), timeout_s=120.0)
        except Exception as exc:
            self._cmd_log.append(f"--  CANCEL cleanup failed: {exc}")

    def connect(self) -> None:
        """Attempt to find and connect to the device. Raises RuntimeError if not found."""
        with self._exclusive():
            if self._device is not None:
                return
            try:
                self._device = CricutMaker()
                # CricutMaker stores the Serial object as self.dev; extract port name from it
                dev = getattr(self._device, "dev", None)
                self.port = getattr(dev, "port", None) if dev is not None else None
                if dev is not None:
                    # Record all serial traffic in studio/logs/ (see serial_log.py).
                    self._device.dev = SerialTranscript.open_new(dev)
                    self.transcript_path = str(self._device.dev.transcript_path)
            except (ValueError, Exception) as exc:
                self._device = None
                self.port = None
                raise RuntimeError(f"No CutCutGo device found: {exc}") from exc
            self._read_firmware_info(self._device)

    def _read_firmware_info(self, d: "CricutMaker") -> None:
        """Ask the firmware who it is ($I) and, on the servo firmware, for $VG.

        Never fails the connection: an unknown firmware just leaves the fields None.
        """
        self.firmware = None
        self.servo_settings = None
        try:
            self.firmware = gp.parse_version(self._send_raw_with_replies(d, b"$I", timeout_s=5.0))
            if self.firmware and gp.servo_supported(self.firmware["build"]):
                self.servo_settings = gp.find(
                    self._send_raw_with_replies(d, b"$VG", timeout_s=5.0), gp.parse_vg)
            if self.mat_firmware:
                # The firmware knows whether the mat is in (e.g. loaded with the
                # button before the app connected): take it from a '?' report.
                self._query_state(d)
        except Exception as exc:
            self._log(f"--  firmware query failed: {exc}")

    @property
    def servo_firmware(self) -> bool:
        return bool(self.firmware) and gp.servo_supported(self.firmware["build"])

    def apply_speed(self, d: "CricutMaker", speed_mode: str) -> None:
        """Set the job speed factor ($VF) before a job. Caller owns the port.

        Old firmware without the servo drive has no $VF: then nothing is sent.
        """
        if not self.servo_firmware:
            self._log(f"--  speed '{speed_mode}' ignored: firmware without servo drive")
            return
        factor = gp.speed_factor(speed_mode, self.firmware.get("release") if self.firmware else None)
        if self.speed_override is not None:
            factor = self.speed_override
            self._log(f"--  test speed factor {factor:g} instead of '{speed_mode}' (service view)")
        replies = self._send_raw_with_replies(d, b"$VF=%.2f" % factor, timeout_s=5.0)
        if not replies or replies[-1] != "ok":
            raise RuntimeError(f"Firmware rejected speed factor {factor}: {replies}")
        if self.servo_settings is not None:
            self.servo_settings["speed_factor"] = factor

    # ── job analysis ($VT, $POS) ─────────────────────────────────────────────

    def _read_pos(self, d: "CricutMaker") -> dict | None:
        try:
            return gp.find(self._send_raw_with_replies(d, b"$POS", timeout_s=5.0), gp.parse_pos)
        except Exception:
            return None

    def _joblog_start(self, d: "CricutMaker") -> dict | None:
        pos = self._read_pos(d)
        self._send_raw_with_replies(d, b"$VT=1", timeout_s=5.0)
        return pos

    def _joblog_finish(self, d: "CricutMaker", pos_before: dict | None, cancelled: bool) -> None:
        """Stop the following-error log and keep it with the encoder error counters."""
        try:
            log = gp.parse_vt(self._send_raw_with_replies(d, b"$VT=0", timeout_s=10.0))
            pos_after = self._read_pos(d)
        except Exception as exc:
            self._log(f"--  job log failed: {exc}")
            return
        errors = None
        if pos_before and pos_after:
            errors = {
                "x": pos_after["x_errors"] - pos_before["x_errors"],
                "y": pos_after["y_errors"] - pos_before["y_errors"],
            }
        self.last_joblog = {
            "time": datetime.datetime.now().isoformat(timespec="seconds"),
            "cancelled": cancelled,
            "log": log,
            "encoder_errors": errors,
            "counts_per_mm": gp.COUNTS_PER_MM,
        }
        self.joblog_armed = False

    # ── servo service ────────────────────────────────────────────────────────

    def _require_servo(self) -> "CricutMaker":
        if self._device is None:
            raise RuntimeError("Device not connected")
        if not self.servo_firmware:
            raise RuntimeError("Firmware ohne Servoantrieb: Funktion nicht verfügbar")
        return self._device

    def read_servo(self) -> dict | None:
        with self._exclusive():
            d = self._require_servo()
            self.servo_settings = gp.find(self._send_raw_with_replies(d, b"$VG", timeout_s=5.0), gp.parse_vg)
            return self.servo_settings

    def set_servo_params(self, x: dict, y: dict) -> dict | None:
        """$VP with d0, kff, kp, ki per axis (firmware accepts it only in Idle)."""
        vals = [x["d0"], x["kff"], x["kp"], x["ki"], y["d0"], y["kff"], y["kp"], y["ki"]]
        cmd = "$VP=" + ",".join(f"{v:.3f}" for v in vals)
        with self._exclusive():
            d = self._require_servo()
            replies = self._send_raw_with_replies(d, cmd.encode("ascii"), timeout_s=5.0)
            if not replies or replies[-1] != "ok":
                raise RuntimeError(f"Firmware hat die Werte abgelehnt: {replies[-1] if replies else 'keine Antwort'}")
            self.servo_settings = gp.find(self._send_raw_with_replies(d, b"$VG", timeout_s=5.0), gp.parse_vg)
            return self.servo_settings

    def set_servo_mode(self, servo: bool, drive: str | None = None) -> dict | None:
        """$VM: drive "burst" (0), "servo" (1, our controller) or "vitro" (2, the Vitro PID, 1.4.0+).
        Without `drive` the old switch: servo True -> "servo", False -> "burst"."""
        drive = drive or ("servo" if servo else "burst")
        codes = {"burst": b"$VM=0", "servo": b"$VM=1", "vitro": b"$VM=2"}
        if drive not in codes:
            raise ValueError(f"Unbekannter Antrieb: {drive}")
        if drive == "vitro" and not (self.firmware and gp.vitro_pid_supported(self.firmware.get("release"))):
            raise RuntimeError("Firmware 1.4.0 oder neuer nötig für den Vitro-Regler")
        with self._exclusive():
            d = self._require_servo()
            replies = self._send_raw_with_replies(d, codes[drive], timeout_s=5.0)
            if not replies or replies[-1] != "ok":
                raise RuntimeError(f"Firmware hat den Wechsel abgelehnt: {replies[-1] if replies else 'keine Antwort'}")
            self.servo_settings = gp.find(self._send_raw_with_replies(d, b"$VG", timeout_s=5.0), gp.parse_vg)
            return self.servo_settings

    def _require_limits(self) -> "CricutMaker":
        d = self._require_servo()
        if not (self.firmware and gp.limits_supported(self.firmware.get("release"))):
            raise RuntimeError("Firmware 1.5.0 oder neuer nötig für Geschwindigkeitsgrenzen")
        return d

    def read_limits(self) -> dict | None:
        """$VA (1.5.0+): servo speed and acceleration limits plus the test speed factor."""
        with self._exclusive():
            d = self._require_limits()
            lim = gp.find(self._send_raw_with_replies(d, b"$VA", timeout_s=5.0), gp.parse_va)
        return {"limits": lim, "speed_override": self.speed_override}

    def set_limits(self, lim: dict) -> dict | None:
        vals = [lim["vx"], lim["vy"], lim["ax"], lim["ay"], lim["umax"]]
        cmd = "$VA=" + ",".join(f"{v:.1f}" for v in vals)
        with self._exclusive():
            d = self._require_limits()
            replies = self._send_raw_with_replies(d, cmd.encode("ascii"), timeout_s=5.0)
            if not replies or replies[-1] != "ok":
                raise RuntimeError(f"Firmware hat die Grenzen abgelehnt: {replies[-1] if replies else 'keine Antwort'}")
            got = gp.find(replies, gp.parse_va)
        return {"limits": got, "speed_override": self.speed_override}

    def set_speed_override(self, factor: float | None) -> dict:
        """Test speed factor for the next jobs instead of the material setting (None = off)."""
        if factor is not None:
            if not (self.firmware and gp.limits_supported(self.firmware.get("release"))):
                raise RuntimeError("Firmware 1.5.0 oder neuer nötig für Testgeschwindigkeiten")
            if not 0.5 <= factor <= 8.0:
                raise ValueError("Faktor muss zwischen 0,5 und 8 liegen")
        self.speed_override = factor
        self._log(f"--  test speed factor {'off' if factor is None else f'{factor:g}'}")
        return {"speed_override": factor}

    def read_counters(self) -> dict | None:
        with self._exclusive():
            d = self._require_servo()
            return self._read_pos(d)

    def servo_test(self, axis: str, distance_mm: float, speed: float, accel: float) -> dict:
        """Home, then one $VS move away from home and one back; returns both traces.

        Tool stays up (homing raises it). Positive counts move away from home.
        """
        counts = round(distance_mm * gp.COUNTS_PER_MM[axis])
        if not 0 < counts <= gp.VS_MAX_COUNTS[axis]:
            raise ValueError("Strecke außerhalb des erlaubten Bereichs")
        with self._exclusive():
            d = self._require_servo()
            self._send(d, [b"$H"])
            self._wait_until_idle(d, threading.Event(), timeout_s=60.0)
            d.tool_up = True
            self._tool_state = "up"
            self._pos_x = 0.0
            self._pos_y = 0.0
            runs = []
            for sign in (1, -1):
                dx, dy = (sign * counts, 0) if axis == "x" else (0, sign * counts)
                cmd = f"$VS={dx},{dy},{speed:g},{accel:g}".encode("ascii")
                replies = self._send_raw_with_replies(d, cmd, timeout_s=40.0)
                trace = gp.parse_vs(replies)
                if trace is None:
                    raise RuntimeError(f"Keine Testfahrt-Daten: {replies[-1] if replies else 'keine Antwort'}")
                trace["command_counts"] = dx if axis == "x" else dy
                runs.append(trace)
                if trace["result"] != 1:
                    break
            return {
                "axis": axis, "distance_mm": distance_mm, "speed": speed, "accel": accel,
                "counts_per_mm": gp.COUNTS_PER_MM[axis], "runs": runs,
            }

    def query(self, cmd: str, timeout_s: float = 15.0) -> list[str]:
        """Send one command and return all reply lines up to ok/error."""
        with self._exclusive():
            if self._device is None:
                raise RuntimeError("Device not connected")
            return self._send_raw_with_replies(self._device, cmd.encode("ascii"), timeout_s)

    def _send(self, d: "CricutMaker", cmds: list) -> None:
        ts = datetime.datetime.now().strftime("%H:%M:%S.%f")[:-3]
        for cmd in cmds:
            self._cmd_log.append(f"{ts}  {cmd.decode('ascii', errors='replace')}")
        d.send_receive_command(cmds)

    def _send_timed(self, d: "CricutMaker", cmds: list, timeout_s: float = 60.0) -> None:
        """Send each command with an explicit serial read timeout.

        send_receive_command uses rx_timeout=20000 which pyserial treats as
        20 000 seconds — effectively infinite. When GRBL enters a hard-alarm
        state (e.g. limit switch triggered mid-move) it stops responding and
        the thread blocks forever. This method bypasses that by writing directly
        and capping each readline at timeout_s seconds.
        """
        ts = datetime.datetime.now().strftime("%H:%M:%S.%f")[:-3]
        for cmd in cmds:
            self._cmd_log.append(f"{ts}  {cmd.decode('ascii', errors='replace')}")
            d.dev.write(cmd + b"\n")
            prev = d.dev.timeout
            d.dev.timeout = timeout_s
            try:
                d.dev.readline()
            except Exception:
                pass
            finally:
                d.dev.timeout = prev

    def get_log(self) -> list[str]:
        return list(self._cmd_log)

    def disconnect(self) -> None:
        with self._exclusive():
            if self._device is not None:
                try:
                    dev = getattr(self._device, "dev", None)
                    if dev is not None:
                        dev.close()
                except Exception:
                    pass
                self._device = None
                self.port = None
            self.firmware = None
            self.servo_settings = None
            self._pos_x = 0.0
            self._pos_y = 0.0
            self._tool_state = "up"
            self._mat_state = "unknown"
            self._mat_feed_mm = 0.0

    def is_connected(self) -> bool:
        return self._device is not None

    def status(self) -> str:
        """Live GRBL state: ready | moving | error | unknown | not_found.

        While another operation owns the port, report 'moving' without touching
        the serial line. 'unknown' means the firmware gave no parsable report.
        """
        if self._device is None:
            return "not_found"
        if not self._lock.acquire(blocking=False):
            return "moving"
        try:
            d = self._device
            if d is None:
                return "not_found"
            try:
                return self._query_state(d)
            except Exception:
                return "error"
        finally:
            self._lock.release()

    def version(self) -> str | None:
        if self._device is None:
            return None
        if self.firmware:
            fw = self.firmware
            return f"GRBL {fw['grbl']} build {fw['build']}" if fw["build"] else f"GRBL {fw['version']}"
        try:
            return self._device.get_version()
        except Exception:
            return None

    def jog(self, dx_mm: float, dy_mm: float) -> None:
        """Move by relative offset. Always raises tool.

        X stays >= 0 (homed carriage, X0 at the home switch). Y has no limit in
        either direction: it moves the mat, an endless axis; Home ($H) makes the
        current mat position Y=0 again.
        """
        with self._exclusive():
            if self._device is None:
                raise RuntimeError("Device not connected")
            new_x = max(0.0, self._pos_x + dx_mm)
            new_y = self._pos_y + dy_mm
            cmds = self._device.move_mm_cmd(new_y, new_x)   # note: (mmy, mmx) order
            self._send(self._device, cmds)
            self._pos_x = new_x
            self._pos_y = new_y
            self._tool_state = "up"

    def home(self) -> None:
        """Raise tool, run homing cycle ($H), wait for completion, reset position."""
        with self._exclusive():
            if self._device is None:
                raise RuntimeError("Device not connected")
            d = self._device
            self._send(d, [b"$H"])
            self._wait_for_grbl_idle(d, timeout=30.0)
            self._pos_x = 0.0
            self._pos_y = 0.0
            self._tool_state = "up"

    def _wait_for_grbl_idle(self, d: "CricutMaker", timeout: float = 30.0) -> None:
        """Poll GRBL with '?' until it reports Idle or timeout expires."""
        deadline = time.time() + timeout
        while time.time() < deadline:
            time.sleep(0.3)
            try:
                d.dev.write(b"?")
                prev_timeout = d.dev.timeout
                d.dev.timeout = 1
                resp = d.dev.readline()
                d.dev.timeout = prev_timeout
                if b"Idle" in resp:
                    return
            except Exception:
                break

    def set_tool(self, action: str) -> None:
        """Lower or raise the active tool carriage.

        T1 = blade carriage. T2 = pen carriage.
        IMPORTANT: T1 auto-lowers the blade internally; sending an additional
        G01Z after T1 exceeds the soft limit and crashes GRBL. Do NOT add G01Z
        after T1. T2 only switches the carriage; an explicit G01Z is needed.
        Always raise the current tool before switching carriages.
        """
        with self._exclusive():
            if self._device is None:
                raise RuntimeError("Device not connected")
            d = self._device
            if action == "up":
                # G01Z0 = fully retracted for both T1 and T2.
                # T1: going from Z=-8.5 to Z=0 = positive direction = sz not set = raises blade.
                # T2: going from Z=+8.5 to Z=0 = negative direction = sz=+1 = raises pen.
                self._send_timed(d, [b"G01Z0F10"])
                d.tool_up = True
            elif action == "pen":
                # Pen = T0 (Clamp B, left holder). Blade = T1. T2 does NOT exist
                # in the CutCutGo firmware — st_select_tool() only handles case 0
                # and case 1. Sending T2 leaves Z steps/mm undefined and hangs the
                # firmware (confirmed: white LED, requires power reset).
                #
                # Raise Z to 0 first so sys_position = 0 steps before switching.
                # At 0 steps, both T1 (43.26 steps/mm) and T0 (11.16 steps/mm)
                # agree: 0 × anything = 0 mm — no position mismatch at the origin.
                # Then G01Z-pressure lowers the pen, identical to draw_mm_cmd.
                self._send_timed(d, [b"G01Z0F10"])                   # raise to 0 in T1
                self._send_timed(d, [b"T0"])                         # switch to pen (Clamp B)
                self._send_timed(d, [b"G01Z-%fF10" % d.pressure])   # lower pen
                d.tool_up = False
            elif action == "blade":
                self._send(d, [b"T1"])
                self._send(d, [b"G01Z-%fF10" % d.pressure])
                d.tool_up = False
            else:
                raise ValueError(f"Unknown action: {action!r}")
            self._tool_state = action

    def mat_feed_mm(self) -> float:
        """Distance the app pulled the mat in (0 when out or unknown)."""
        return self._mat_feed_mm if self._mat_state == "loaded" else 0.0

    def mat_move(self, action: str, load_mm: float = MAT_LOAD_MM) -> None:
        """Load or eject the mat, like the up/down button on the machine.

        'load'  pulls the mat in by load_mm so it sits under the feed rollers
                (no-op when it is already loaded, to avoid feeding twice).
        'eject' moves it back out by the distance it was pulled in; when that is
                not known it moves back by load_mm, so the button never gets
                stuck on a wrong state.
        The firmware does not track Y across jobs, so moves are relative to the
        tracked Y. The tool is raised first, and the call returns once idle.
        """
        if action not in ("load", "eject"):
            raise ValueError(f"Unknown mat action: {action!r}")
        if not 0 < load_mm <= 50:
            raise ValueError("load_mm must be within (0, 50]")
        with self._exclusive():
            d = self._device
            if d is None:
                raise RuntimeError("Device not connected")
            if self.mat_firmware:
                self._mat_move_firmware(d, action, load_mm)
                return
            if action == "load":
                if self._mat_state == "loaded":
                    return
                delta = load_mm
            else:
                delta = -(self._mat_feed_mm if self._mat_state == "loaded" else load_mm)
            target = self._pos_y + delta
            self._send_timed(d, [b"G01Z0F10"])
            d.tool_up = True
            self._tool_state = "up"
            self._send_timed(d, [b"G01Y%fF10" % target], timeout_s=60.0)
            self._wait_until_idle(d, threading.Event(), timeout_s=120.0)
            self._pos_y = target
            self._mat_state = "loaded" if action == "load" else "out"
            self._mat_feed_mm = load_mm if action == "load" else 0.0

    def _mat_move_firmware(self, d: "CricutMaker", action: str, load_mm: float) -> None:
        """Load/eject with '$MAT' (firmware 1.1.0+), the state the button uses too.

        '$MAT=<mm>' loads (and makes <mm> the button's distance), '$MAT=0'
        ejects by the stored feed plus any Y moved since. The firmware answers
        'ok' before the move starts, so wait until a '?' report shows Idle
        with the requested state, not just Idle.
        """
        want_loaded = action == "load"
        self._send_timed(d, [b"G01Z0F10"])
        d.tool_up = True
        self._tool_state = "up"
        self._query_state(d)
        if (self._mat_state == "loaded") == want_loaded:
            return
        cmd = f"$MAT={load_mm:g}" if want_loaded else "$MAT=0"
        replies = self._send_raw_with_replies(d, cmd.encode("ascii"), timeout_s=10.0)
        final = next((r for r in reversed(replies) if gp.is_final(r)), None)
        if final != "ok":
            raise RuntimeError(f"Firmware lehnt {cmd} ab: {final or 'keine Antwort'}")
        deadline = time.monotonic() + 120.0
        while time.monotonic() < deadline:
            state = self._query_state(d)
            if state == "ready" and (self._mat_state == "loaded") == want_loaded:
                self._pos_y = 0.0
                return
            if state == "error":
                break
            time.sleep(0.25)
        raise RuntimeError("Matte: Firmware meldet den neuen Zustand nicht")

    def send_raw(self, cmd: str) -> None:
        reason = gp.blocked_reason(cmd)
        if reason:
            raise ValueError(reason)
        with self._exclusive():
            if self._device is None:
                raise RuntimeError("Device not connected")
            self._send_raw_with_replies(self._device, cmd.encode("ascii"))

    def _send_raw_with_replies(self, d: "CricutMaker", cmd: bytes, timeout_s: float = 15.0,
                               log: bool = True) -> list[str]:
        """Write one line and log the device's reply lines (up to 'ok' / 'error:N').

        Lets the raw terminal show answers such as the `$I` version line.
        Stops at the first ok/error line, an empty read (timeout) or 400 lines. The long
        timeout is for diagnostic commands that block the firmware for seconds ($PUL, $VS).
        """
        if log:
            self._log(cmd.decode("ascii", errors="replace"))
        d.dev.write(cmd + b"\n")
        replies: list[str] = []
        prev = d.dev.timeout
        d.dev.timeout = timeout_s
        try:
            for _ in range(400):
                line = d.dev.readline()
                if not line:
                    break
                text = line.decode("ascii", errors="replace").strip()
                if not text:
                    continue
                replies.append(text)
                if log:
                    self._log(f"<  {text}")
                if text == "ok" or text.startswith("error"):
                    break
        finally:
            d.dev.timeout = prev
        return replies

    def read_io(self) -> dict:
        """'$IO' (firmware 1.1.0+): ports A..G and analog inputs, read-only.

        Polled by the service view while "Sensor anzeigen" is on, so the
        replies are not written to the command log.
        """
        with self._exclusive():
            d = self._device
            if d is None:
                raise RuntimeError("Device not connected")
            if not self.mat_firmware:
                raise RuntimeError("Firmware 1.1.0 oder neuer nötig für $IO")
            replies = self._send_raw_with_replies(d, b"$IO", timeout_s=3.0, log=False)
        io = gp.parse_io(replies)
        if io is None:
            final = next((r for r in reversed(replies) if gp.is_final(r)), None)
            raise RuntimeError(f"$IO: keine Messwerte ({final or 'keine Antwort'})")
        return io

    @property
    def sensor_firmware(self) -> bool:
        return bool(self.firmware) and gp.sensor_supported(self.firmware.get("release"))

    def read_sensor(self, range_high: bool | None = None) -> dict:
        """'$SN' (firmware 1.2.0+): red, green, blue of the carriage colour sensor.

        range_high switches the full scale (375 / 10000 lux) before reading.
        Polled by the service view, so not written to the command log.
        """
        with self._exclusive():
            d = self._device
            if d is None:
                raise RuntimeError("Device not connected")
            if not self.sensor_firmware:
                raise RuntimeError("Firmware 1.2.0 oder neuer nötig für den Farbsensor")
            cmd = b"$SN" if range_high is None else (b"$SN=1" if range_high else b"$SN=0")
            replies = self._send_raw_with_replies(d, cmd, timeout_s=3.0, log=range_high is not None)
        sn = gp.parse_sn(replies)
        if sn is None:
            final = next((r for r in reversed(replies) if gp.is_final(r)), None)
            raise RuntimeError(f"$SN: keine Antwort ({final or 'Zeitüberschreitung'})")
        if "error" in sn:
            raise RuntimeError("Farbsensor antwortet nicht" if sn["error"] == "nak"
                               else f"Unerwarteter Sensor ({sn['error']})")
        return sn

    def set_light(self, on: bool) -> bool:
        """'$LIGHT=1|0' (firmware 1.2.0+): the light under the carriage."""
        with self._exclusive():
            d = self._device
            if d is None:
                raise RuntimeError("Device not connected")
            if not self.sensor_firmware:
                raise RuntimeError("Firmware 1.2.0 oder neuer nötig für die Sensor-Lampe")
            replies = self._send_raw_with_replies(d, b"$LIGHT=1" if on else b"$LIGHT=0", timeout_s=3.0)
        state = gp.parse_light(replies)
        if state is None:
            final = next((r for r in reversed(replies) if gp.is_final(r)), None)
            raise RuntimeError(f"$LIGHT: {final or 'keine Antwort'}")
        return state

    def reset_position(self) -> None:
        """Reset tracked (x, y) to (0, 0) without moving the device."""
        with self._exclusive():
            self._pos_x = 0.0
            self._pos_y = 0.0

    def get_position(self) -> dict:
        return {
            "x_mm": self._pos_x,
            "y_mm": self._pos_y,
            "tool_state": self._tool_state,
            "mat_state": self._mat_state,
            "mat_feed_mm": self._mat_feed_mm if self._mat_state == "loaded" else 0.0,
            "enc_x_mm": self._enc[0] if self._enc else None,
            "enc_y_mm": self._enc[1] if self._enc else None,
            "buttons": self._buttons,
        }

    def get_raw(self) -> CricutMaker | None:
        return self._device


_instance: DeviceService | None = None
_instance_lock = threading.Lock()


def get_device_service() -> DeviceService:
    global _instance
    with _instance_lock:
        if _instance is None:
            _instance = DeviceService()
    return _instance
