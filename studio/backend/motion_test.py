"""Command lists for listening tests of X/Y motion (tool up, no material).

Background (see docs/PROJECT_CONTEXT.md): the firmware drives each axis in short
bursts and alternates X and Y inside one coupled G01 move. A single axis runs
quietly, a coupled move rattles. 'stairs' replaces the coupled move by short
single-axis moves to see whether that is quieter.

All moves are relative (the caller wraps them in G91 ... G90) and end where
they started.
"""
from __future__ import annotations

import math

PATTERNS = ("x", "y", "diagonal", "stairs")
MAX_COMMANDS = 5000


def _move(feed: int, x: float | None = None, y: float | None = None) -> bytes:
    axes = b""
    if x is not None:
        axes += b"X%f" % x
    if y is not None:
        axes += b"Y%f" % y
    return b"G01" + axes + b"F%d" % feed


def build_motion_test(
    pattern: str,
    length_x_mm: float,
    length_y_mm: float,
    feed: int,
    step_mm: float,
    repeats: int,
) -> list[bytes]:
    if pattern not in PATTERNS:
        raise ValueError(f"pattern must be one of {PATTERNS}")
    if step_mm <= 0:
        raise ValueError("step_mm must be positive")

    one_way: list[bytes]
    back: list[bytes]
    if pattern == "x":
        one_way = [_move(feed, x=length_x_mm)]
        back = [_move(feed, x=-length_x_mm)]
    elif pattern == "y":
        one_way = [_move(feed, y=length_y_mm)]
        back = [_move(feed, y=-length_y_mm)]
    elif pattern == "diagonal":
        one_way = [_move(feed, x=length_x_mm, y=length_y_mm)]
        back = [_move(feed, x=-length_x_mm, y=-length_y_mm)]
    else:  # stairs: alternate single-axis moves, deviation from the line <= step_mm
        n = max(1, math.ceil(max(abs(length_x_mm), abs(length_y_mm)) / step_mm))
        dx, dy = length_x_mm / n, length_y_mm / n
        one_way = []
        back = []
        for _ in range(n):
            one_way += [_move(feed, x=dx), _move(feed, y=dy)]
            back += [_move(feed, y=-dy), _move(feed, x=-dx)]

    cmds = (one_way + back) * repeats
    if len(cmds) > MAX_COMMANDS:
        raise ValueError(f"test would need {len(cmds)} commands (max {MAX_COMMANDS})")
    return cmds
