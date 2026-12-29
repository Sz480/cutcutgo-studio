"""Parsing of the Treecut firmware's reply lines (CutcutGo up to 1.7.0).

The firmware answers GRBL commands with zero or more `[...]` report lines
followed by `ok` or `error:N`. This module only turns those lines into data;
sending is done by DeviceService.
"""
from __future__ import annotations

import re

# First firmware build with the servo drive and the v1.0 command set
# ($VG, $VF, $VS, $VT, $POS with error counters).
MIN_SERVO_BUILD = 26122724

# Job speed choice -> $VF factor on the programmed feed. The app sends F10, which the firmware
# clamps to F1500 = 25 mm/s: path speed = 25 mm/s x factor.
# 1.6.0+ (encoders above the servo tick): 25 / 35 / 40 mm/s (fast was 50 in 1.7.0, quality dropped). Faster was tested (up to 150 mm/s)
# and loses quality (steps in curves), see firmware/DESIGN.md (Speeds).
QUALITY_SPEED_FIRMWARE = (1, 6, 0)
SPEED_FACTORS_QUALITY: dict[str, float] = {"slow": 1.0, "normal": 1.4, "fast": 1.6}

SPEED_FACTORS: dict[str, float] = {
    "slow": 0.8,
    "normal": 1.0,
    "fast": 1.2,
}

# Release names for builds that predate the [FW:] line (firmware 1.1.0+ reports
# its own X.Y.Z). The app shows only X.Y.Z; the build id stays internal.
KNOWN_RELEASES: dict[int, str] = {
    26122724: "1.0.0",
}

# First release with the one mat state ($MAT, Mat field in '?'), $IO and [FW:].
MAT_FIRMWARE = (1, 1, 0)
# First release with the carriage light ($LIGHT) and colour sensor ($SN).
SENSOR_FIRMWARE = (1, 2, 0)


_VER = re.compile(r"^\[VER:([^:\]]*):?[^\]]*\]$")
_FW = re.compile(r"^\[FW:(\d+\.\d+\.\d+):(\d+)\]$")
_MAT_FIELD = re.compile(r"\|Mat:([01]),(-?\d+(?:\.\d+)?)")
_MAT = re.compile(r"^\[MAT:([01]),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]$")
_SN = re.compile(r"^\[SN:(\d+),(\d+),(\d+),([01]),([01])\]$")
_SN_ERR = re.compile(r"^\[SN:ERR=([^\]]+)\]$")
_ENC_FIELD = re.compile(r"\|Enc:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)")
# Our buttons field follows |Enc:. GRBL's own |Pn: earlier in the report (probe/limit pins of
# the AVR original, always "P" here) is ignored.
_PN_FIELD = re.compile(r"\|Enc:[^|>]*\|Pn:([A-Z]*)")
_LIGHT = re.compile(r"^\[LIGHT:([01])\]$")
_SERVO_KEYS = ("d0", "kff", "kp", "ki")


def is_final(line: str) -> bool:
    """True for the line that ends a command's reply: `ok` or `error:N`."""
    return line == "ok" or line.startswith("error")


def parse_version(replies: list[str]) -> dict | None:
    """Parse the `$I` reply. `[VER:1.1h.26122724:]` -> grbl '1.1h', build 26122724.

    Returns None when no VER line is present. `build` is None when the version
    has no numeric build part (original firmware). `release` is the Treecut
    firmware version X.Y.Z: from the `[FW:1.1.0:26122801]` line (1.1.0+), from
    KNOWN_RELEASES for older builds, else None (development build or original).
    """
    result = None
    release = None
    for line in replies:
        s = line.strip()
        fw = _FW.match(s)
        if fw:
            release = fw.group(1)
            continue
        m = _VER.match(s)
        if not m or result is not None:
            continue
        text = m.group(1)
        parts = text.split(".")
        build_id = None
        if len(parts) >= 3 and parts[-1].isdigit():
            build_id = int(parts[-1])
            grbl = ".".join(parts[:-1])
        else:
            grbl = text
        result = {"version": text, "grbl": grbl, "build": build_id}
    if result is None:
        return None
    if release is None and result["build"] is not None:
        release = KNOWN_RELEASES.get(result["build"])
    result["release"] = release
    return result


def release_tuple(release: str | None) -> tuple[int, ...] | None:
    if not release:
        return None
    try:
        return tuple(int(p) for p in release.split("."))
    except ValueError:
        return None


def mat_supported(release: str | None) -> bool:
    """Firmware keeps the mat state itself ($MAT, Mat field in the status report)."""
    t = release_tuple(release)
    return t is not None and t >= MAT_FIRMWARE


def sensor_supported(release: str | None) -> bool:
    """Firmware has $LIGHT and $SN (1.2.0+)."""
    t = release_tuple(release)
    return t is not None and t >= SENSOR_FIRMWARE


def speed_factor(speed_mode: str, release: str | None) -> float:
    """$VF for a speed choice: 25/35/40 mm/s on 1.6.0+, 20/25/30 mm/s before."""
    t = release_tuple(release)
    table = SPEED_FACTORS_QUALITY if (t is not None and t >= QUALITY_SPEED_FIRMWARE) else SPEED_FACTORS
    return table[speed_mode]


def parse_sn(replies: list[str]) -> dict | None:
    """`[SN:r,g,b,light,range]` -> counts (16 bit) plus light and range;
    `[SN:ERR=nak]` -> {"error": "nak"}."""
    for line in replies:
        s = line.strip()
        m = _SN.match(s)
        if m:
            r, g, b, light, rng = (int(v) for v in m.groups())
            return {"red": r, "green": g, "blue": b, "light": light == 1,
                    "range_lux": 10000 if rng == 1 else 375}
        e = _SN_ERR.match(s)
        if e:
            return {"error": e.group(1)}
    return None


def parse_light(replies: list[str]) -> bool | None:
    for line in replies:
        m = _LIGHT.match(line.strip())
        if m:
            return m.group(1) == "1"
    return None


def parse_mat_field(line: str | bytes) -> dict | None:
    """Mat field of a '?' report (1.1.0+): `<Idle|...|Mat:1,10.0>` -> loaded, feed."""
    if isinstance(line, bytes):
        line = line.decode("ascii", "replace")
    m = _MAT_FIELD.search(line)
    if not m:
        return None
    return {"loaded": m.group(1) == "1", "feed_mm": float(m.group(2))}


def parse_enc_field(line: str | bytes) -> tuple[float, float] | None:
    """Live encoder position of a '?' report (1.3.0+): `|Enc:12.345,-3.210` -> (x, y) in mm."""
    if isinstance(line, bytes):
        line = line.decode("ascii", "replace")
    m = _ENC_FIELD.search(line)
    return (float(m.group(1)), float(m.group(2))) if m else None


def parse_buttons(line: str | bytes) -> str:
    """Buttons held down in a '?' report (1.3.0+): `|Pn:HU` -> "HU" (H pause, S logo,
    U load, O power); "" when none is pressed or the field is missing."""
    if isinstance(line, bytes):
        line = line.decode("ascii", "replace")
    m = _PN_FIELD.search(line)
    return m.group(1) if m else ""


def parse_mat(line: str) -> dict | None:
    """`[MAT:1,10.0,10.0]` -> loaded, feed (mm pulled in), load distance."""
    m = _MAT.match(line.strip())
    if not m:
        return None
    return {"loaded": m.group(1) == "1", "feed_mm": float(m.group(2)), "load_mm": float(m.group(3))}


def servo_supported(build: int | None) -> bool:
    return build is not None and build >= MIN_SERVO_BUILD


def parse_vg(line: str) -> dict | None:
    """Parse `[VG:d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy,VF=1.00]` (1.7.0+) or the older form
    with `,VM=<0|1|2>` at the end."""
    line = line.strip()
    if not (line.startswith("[VG:") and line.endswith("]")):
        return None
    fields = line[4:-1].split(",")
    if len(fields) not in (9, 10):
        return None
    try:
        nums = [float(f) for f in fields[:8]]
        vf = float(fields[8].split("=", 1)[1]) if fields[8].startswith("VF=") else None
        vm = 1 if len(fields) == 9 else (int(fields[9].split("=", 1)[1]) if fields[9].startswith("VM=") else None)
    except (ValueError, IndexError):
        return None
    if vf is None or vm is None:
        return None
    return {
        "x": dict(zip(_SERVO_KEYS, nums[:4])),
        "y": dict(zip(_SERVO_KEYS, nums[4:])),
        "speed_factor": vf,
        "servo_enabled": vm >= 1,
    }


def find(replies: list[str], parser) -> dict | None:
    """Return the first reply line the parser accepts."""
    for line in replies:
        r = parser(line)
        if r is not None:
            return r
    return None


# ── servo service commands ────────────────────────────────────────────────────

# Firmware v1.0 defaults (motor.c HAL_SERVO_X / HAL_SERVO_Y): d0, kff, kp, ki.
DEFAULT_SERVO = {
    "x": {"d0": 10.0, "kff": 1.69, "kp": 0.6, "ki": 0.0},
    "y": {"d0": 9.0, "kff": 1.58, "kp": 0.6, "ki": 0.0},
}


# $VS limits in the firmware (counts, mm/s, mm/s^2).


def blocked_reason(cmd: str) -> str | None:
    """Commands the app never sends from the terminal (they can hang or unlock the machine)."""
    c = cmd.strip()
    if "\x18" in c:
        return "Ctrl-X (Soft-Reset) ist gesperrt."
    if "!" in c:
        return "'!' (Feed-Hold) ist gesperrt."
    up = c.upper().replace(" ", "")
    if up.startswith("$X"):
        return "'$X' (Alarm entsperren) ist gesperrt."
    if up.startswith("$RST"):
        return "'$RST' (Einstellungen zurücksetzen) ist gesperrt."
    if up.startswith("T2"):
        return "'T2' gibt es nicht und hängt die Firmware auf (Stift = T0, Messer = T1)."
    return None
