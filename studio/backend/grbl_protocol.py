"""Parsing of the CutcutGo firmware's reply lines.

The firmware answers GRBL commands with zero or more `[...]` report lines
followed by `ok` or `error:N`. This module only turns those lines into data;
sending is done by DeviceService.
"""
from __future__ import annotations

import re

# First firmware build with the servo drive and the v1.0 command set
# ($VG, $VF, $VS, $VT, $POS with error counters).
MIN_SERVO_BUILD = 26122724

# Job speed choice -> $VF factor on the programmed feed (firmware accepts 0.5..2).
SPEED_FACTORS: dict[str, float] = {
    "slow": 0.8,
    "normal": 1.0,
    "fast": 1.2,
}

_VER = re.compile(r"^\[VER:([^:\]]*):?[^\]]*\]$")
_POS = re.compile(
    r"^\[POS:X rel=(-?\d+) th=(-?\d+) Y rel=(-?\d+) th=(-?\d+) Xerr=(-?\d+) Yerr=(-?\d+)\]$"
)
_SERVO_KEYS = ("d0", "kff", "kp", "ki")


def is_final(line: str) -> bool:
    """True for the line that ends a command's reply: `ok` or `error:N`."""
    return line == "ok" or line.startswith("error")


def parse_version(replies: list[str]) -> dict | None:
    """Parse the `$I` reply. `[VER:1.1h.26122724:]` -> grbl '1.1h', build 26122724.

    Returns None when no VER line is present. `build` is None when the version
    has no numeric build part (original firmware).
    """
    for line in replies:
        m = _VER.match(line.strip())
        if not m:
            continue
        text = m.group(1)
        parts = text.split(".")
        build_id = None
        if len(parts) >= 3 and parts[-1].isdigit():
            build_id = int(parts[-1])
            grbl = ".".join(parts[:-1])
        else:
            grbl = text
        return {"version": text, "grbl": grbl, "build": build_id}
    return None


def servo_supported(build: int | None) -> bool:
    return build is not None and build >= MIN_SERVO_BUILD


def parse_vg(line: str) -> dict | None:
    """Parse `[VG:d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy,VF=1.00,VM=1]`."""
    line = line.strip()
    if not (line.startswith("[VG:") and line.endswith("]")):
        return None
    fields = line[4:-1].split(",")
    if len(fields) != 10:
        return None
    try:
        nums = [float(f) for f in fields[:8]]
        vf = float(fields[8].split("=", 1)[1]) if fields[8].startswith("VF=") else None
        vm = int(fields[9].split("=", 1)[1]) if fields[9].startswith("VM=") else None
    except (ValueError, IndexError):
        return None
    if vf is None or vm is None:
        return None
    return {
        "x": dict(zip(_SERVO_KEYS, nums[:4])),
        "y": dict(zip(_SERVO_KEYS, nums[4:])),
        "speed_factor": vf,
        "servo_enabled": vm == 1,
    }


def parse_pos(line: str) -> dict | None:
    """Parse `[POS:X rel=.. th=.. Y rel=.. th=.. Xerr=.. Yerr=..]` (encoder counts)."""
    m = _POS.match(line.strip())
    if not m:
        return None
    xr, xt, yr, yt, xe, ye = (int(g) for g in m.groups())
    return {
        "x_encoder": xr, "x_target": xt,
        "y_encoder": yr, "y_target": yt,
        "x_errors": xe, "y_errors": ye,
    }


def find(replies: list[str], parser) -> dict | None:
    """Return the first reply line the parser accepts."""
    for line in replies:
        r = parser(line)
        if r is not None:
            return r
    return None
