"""Serial transcript: every line sent to / received from the machine goes to a file.

One file per connection in studio/logs/ (git-ignored), e.g. serial_20261228_101530.log:

    10:15:31.204 > $H
    10:15:31.230 < ok
    10:15:40.101 < [SERVO:resync=-3,12]

'>' = sent by the app, '<' = received from the machine. The file is flushed on
every line, so it can be read while the app is still running.
"""
from __future__ import annotations

import datetime
import os
from pathlib import Path

# studio/logs in the source tree; the packaged app sets TREECUT_LOG_DIR to a writable
# folder in the user's app data (the program folder may be read-only).
LOG_DIR = Path(os.environ.get("TREECUT_LOG_DIR") or Path(__file__).parent.parent / "logs")


def _now() -> str:
    return datetime.datetime.now().strftime("%H:%M:%S.%f")[:-3]


class SerialTranscript:
    """Transparent proxy around a pyserial Serial that records all traffic.

    Attribute reads and writes (timeout, port, ...) are forwarded to the real
    port; only write() and readline()/read() are wrapped. Logging never raises:
    a full disk must not stop a job.
    """

    def __init__(self, ser, path: Path) -> None:
        object.__setattr__(self, "_ser", ser)
        object.__setattr__(self, "_rx_partial", b"")
        object.__setattr__(self, "transcript_path", path)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            object.__setattr__(self, "_fh", open(path, "a", encoding="utf-8", buffering=1))
        except OSError:
            object.__setattr__(self, "_fh", None)
        self._note(f"-- connected {getattr(ser, 'port', '?')}")

    @classmethod
    def open_new(cls, ser) -> "SerialTranscript":
        stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        return cls(ser, LOG_DIR / f"serial_{stamp}.log")

    def _note(self, text: str) -> None:
        fh = self._fh
        if fh is None:
            return
        try:
            fh.write(f"{_now()} {text}\n")
        except (OSError, ValueError):
            pass

    def _rx(self, data: bytes) -> None:
        """Log received bytes line by line (a read may deliver partial lines)."""
        buf = self._rx_partial + data
        *lines, rest = buf.split(b"\n")
        object.__setattr__(self, "_rx_partial", rest)
        for ln in lines:
            text = ln.decode("ascii", errors="replace").rstrip("\r")
            if text.startswith("<") and text.endswith(">"):
                continue   # status report answering '?', polled 4x per second during a job
            self._note("< " + text)

    def write(self, data):
        n = self._ser.write(data)
        if bytes(data) == b"?":
            return n       # status poll, not logged (see _rx)
        for ln in bytes(data).replace(b"\r", b"").split(b"\n"):
            if ln:
                self._note("> " + ln.decode("ascii", errors="replace"))
        return n

    def readline(self, *args, **kwargs):
        line = self._ser.readline(*args, **kwargs)
        if line:
            self._rx(line if line.endswith(b"\n") else line + b"\n")
        return line

    def read(self, *args, **kwargs):
        data = self._ser.read(*args, **kwargs)
        if data:
            self._rx(data)
        return data

    def close(self):
        try:
            self._note("-- closed")
            if self._fh is not None:
                self._fh.close()
        finally:
            self._ser.close()

    def __getattr__(self, name):
        return getattr(self._ser, name)

    def __setattr__(self, name, value):
        setattr(self._ser, name, value)
