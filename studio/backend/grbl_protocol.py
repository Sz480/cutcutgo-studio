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

# Job speed choice -> $VF factor on the programmed feed (firmware accepts 0.5..2, 1.5.0+: ..8).
# The app sends F10, which the firmware clamps to F1500 = 25 mm/s: path speed = 25 mm/s x factor.
BASE_SPEED_MM_S = 25.0
# 1.6.0+: the encoder interrupt pre-empts the servo tick and the limits default to 100/75 mm/s,
# so the choices are 50 / 75 / 100 mm/s path speed (2 / 3 / 4 x 25 mm/s).
FAST_SPEED_FIRMWARE = (1, 6, 0)
SPEED_FACTORS_FAST: dict[str, float] = {"slow": 2.0, "normal": 3.0, "fast": 4.0}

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
# First release with the Vitro PID as a second servo controller ($VM=2, $VK).
VITRO_PID_FIRMWARE = (1, 4, 0)
# First release with settable servo speed/acceleration limits ($VA) and $VF up to 8.
LIMITS_FIRMWARE = (1, 5, 0)
DEFAULT_LIMITS_150 = {"vx": 50.0, "vy": 50.0, "ax": 300.0, "ay": 300.0, "umax": 45.0}
DEFAULT_LIMITS_160 = {"vx": 100.0, "vy": 75.0, "ax": 500.0, "ay": 400.0, "umax": 55.0}


def default_limits(release: str | None) -> dict:
    """Firmware defaults of $VA: 1.6.0 raised them (run 2 of the 1.5.0 speed test)."""
    t = release_tuple(release)
    return dict(DEFAULT_LIMITS_160 if (t is not None and t >= (1, 6, 0)) else DEFAULT_LIMITS_150)
_VA = re.compile(r"^\[VA:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]$")

_VER = re.compile(r"^\[VER:([^:\]]*):?[^\]]*\]$")
_FW = re.compile(r"^\[FW:(\d+\.\d+\.\d+):(\d+)\]$")
_MAT_FIELD = re.compile(r"\|Mat:([01]),(-?\d+(?:\.\d+)?)")
_MAT = re.compile(r"^\[MAT:([01]),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]$")
_IO = re.compile(r"^\[IO:([A-G]),ANSEL=([0-9A-F]{8}),TRIS=([0-9A-F]{8}),PORT=([0-9A-F]{8})\]$")
_SN = re.compile(r"^\[SN:(\d+),(\d+),(\d+),([01]),([01])\]$")
_SN_ERR = re.compile(r"^\[SN:ERR=([^\]]+)\]$")
_ENC_FIELD = re.compile(r"\|Enc:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)")
# Our buttons field follows |Enc:. GRBL's own |Pn: earlier in the report (probe/limit pins of
# the AVR original, always "P" here) is ignored.
_PN_FIELD = re.compile(r"\|Enc:[^|>]*\|Pn:([A-Z]*)")
_LIGHT = re.compile(r"^\[LIGHT:([01])\]$")
_AD = re.compile(r"^\[AD:(-?\d+(?:,-?\d+)*)\]$")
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
    has no numeric build part (original firmware). `release` is the CutcutGo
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


def vitro_pid_supported(release: str | None) -> bool:
    """Firmware has the Vitro PID as second servo controller ($VM=2, $VK; 1.4.0+)."""
    t = release_tuple(release)
    return t is not None and t >= VITRO_PID_FIRMWARE


def limits_supported(release: str | None) -> bool:
    """Firmware has $VA (servo speed/acceleration limits) and $VF up to 8 (1.5.0+)."""
    t = release_tuple(release)
    return t is not None and t >= LIMITS_FIRMWARE


def speed_factor(speed_mode: str, release: str | None) -> float:
    """$VF for a speed choice: 50/75/100 mm/s on 1.6.0+, 20/25/30 mm/s before."""
    t = release_tuple(release)
    table = SPEED_FACTORS_FAST if (t is not None and t >= FAST_SPEED_FIRMWARE) else SPEED_FACTORS
    return table[speed_mode]


def parse_va(line: str) -> dict | None:
    """`[VA:50.0,50.0,300,300,45.0]` -> vx, vy (mm/s), ax, ay (mm/s^2), umax (%)."""
    m = _VA.match(line.strip())
    if not m:
        return None
    return dict(zip(("vx", "vy", "ax", "ay", "umax"), (float(g) for g in m.groups())))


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


def parse_io(replies: list[str]) -> dict | None:
    """Parse the `$IO` reply: ports A..G (ANSEL/TRIS/PORT) and analog inputs AN0..AN27.

    An analog value of -1 means "not sampled" (the pin is used as digital).
    """
    ports: dict[str, dict] = {}
    adc: list[int] | None = None
    for line in replies:
        s = line.strip()
        m = _IO.match(s)
        if m:
            ports[m.group(1)] = {
                "ansel": int(m.group(2), 16),
                "tris": int(m.group(3), 16),
                "port": int(m.group(4), 16),
            }
            continue
        a = _AD.match(s)
        if a:
            adc = [int(v) for v in a.group(1).split(",")]
    if not ports and adc is None:
        return None
    return {"ports": ports, "adc": adc or []}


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
        "servo_enabled": vm >= 1,
        # job drive ($VM): burst (0), servo with our controller (1), servo with the Vitro PID (2, 1.4.0+)
        "drive": {0: "burst", 1: "servo", 2: "vitro"}.get(vm, "servo"),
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


# ── servo service commands ────────────────────────────────────────────────────

# Firmware v1.0 defaults (motor.c HAL_SERVO_X / HAL_SERVO_Y): d0, kff, kp, ki.
DEFAULT_SERVO = {
    "x": {"d0": 10.0, "kff": 1.69, "kp": 0.6, "ki": 0.0},
    "y": {"d0": 9.0, "kff": 1.58, "kp": 0.6, "ki": 0.0},
}

COUNTS_PER_MM = {"x": 94.08, "y": 233.12}

# $VS limits in the firmware (counts, mm/s, mm/s^2).
VS_MAX_COUNTS = {"x": 9000, "y": 6000}
VS_SPEED = (2.0, 60.0)
VS_ACCEL = (20.0, 2000.0)

_VS_HEAD = re.compile(r"^\[VS:result=(-?\d+) n=(\d+) dec=(\d+) ms=(\d+)\]$")
_VT_HEAD = re.compile(r"^\[VT:n=(\d+) window=(\d+)ms\]$")
_SERIES = re.compile(r"^\[([A-Z]+):(-?\d+(?:,-?\d+)*)\]$")

VS_RESULT_TEXT = {
    1: "fertig",
    2: "Abbruch: Schleppfehler zu groß",
    3: "Abbruch: Achse blockiert",
    4: "Abbruch: Zeitüberschreitung",
}


def _series(replies: list[str]) -> dict[str, list[int]]:
    out: dict[str, list[int]] = {}
    for line in replies:
        m = _SERIES.match(line.strip())
        if m:
            out.setdefault(m.group(1), []).extend(int(v) for v in m.group(2).split(","))
    return out


def parse_vs(replies: list[str]) -> dict | None:
    """Parse a $VS reply: header plus XP/YP (counts from the start) and XU/YU (drive x10 %)."""
    head = None
    for line in replies:
        head = _VS_HEAD.match(line.strip())
        if head:
            break
    if not head:
        return None
    result, n, dec, ms = (int(g) for g in head.groups())
    s = _series(replies)
    return {
        "result": result,
        "result_text": VS_RESULT_TEXT.get(result, f"Ergebnis {result}"),
        "n": n,
        "dt_ms": dec,
        "duration_ms": ms,
        "x_counts": s.get("XP", [])[:n],
        "y_counts": s.get("YP", [])[:n],
        "x_drive": [v / 10.0 for v in s.get("XU", [])[:n]],
        "y_drive": [v / 10.0 for v in s.get("YU", [])[:n]],
    }


def parse_vt(replies: list[str]) -> dict | None:
    """Parse a $VT=0 reply: following error per window (counts), mean and max per axis."""
    head = None
    for line in replies:
        head = _VT_HEAD.match(line.strip())
        if head:
            break
    if not head:
        return None
    n, window = int(head.group(1)), int(head.group(2))
    s = _series(replies)
    return {
        "n": n,
        "window_ms": window,
        "x_mean": s.get("EXMEAN", [])[:n],
        "y_mean": s.get("EYMEAN", [])[:n],
        "x_max": s.get("EXMAX", [])[:n],
        "y_max": s.get("EYMAX", [])[:n],
    }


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
