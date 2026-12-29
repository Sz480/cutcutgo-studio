"""Machine geometry: the one place for travel, tool and sensor offsets.

Coordinates are machine coordinates after Home ($H): X0 = carriage at its home switch (left),
Y0 = where the mat is at Home. An offset says at which carriage/mat position the tool (or the
sensor) is over the top-left corner of the mat (paper position 0/0), so for a point (x, y) on
the paper the machine goes to (x + offset_x, y + offset_y).
"""
from __future__ import annotations

# Carriage from home to the end stop (measured on the machine, 2026-12-29). Jobs and jogging
# stay 2 mm before it.
X_TRAVEL_MM = 345.0
X_JOG_MAX_MM = X_TRAVEL_MM - 2.0

# Absolute Y moves (service view): the mat is endless, this only catches typing errors.
Y_MOVE_MAX_MM = 700.0

# Tool over the mat's top-left corner. The pen holder (left) sits 38 mm left of the blade holder
# (right), so the carriage has to go 38 mm further right for the pen.
TOOL_HOME_OFFSET_MM: dict[str, tuple[float, float]] = {
    'blade': (0.0, 44.0),
    'pen':   (38.0, 44.0),
}

# Colour sensor (ISL29125) on the carriage, between the blade (right) and the pen (left): the
# carriage goes 23 mm further right than for the blade to put the sensor over a point, like it goes
# 38 mm further for the pen. X: Vitro-Media-Lab/Cricut-Maker-Servo, measured on their Maker 1 by
# cutting rings around printed discs (README "Print then cut": "about 23 mm"; their code scans at
# blade X + 24.8 in the simulator); every Maker 1 is built the same, so it is taken as valid here
# (owner's decision, 2026-12-29). Y: 44 mm like the tools (owner's estimate).
# (Was -23 for a few minutes: "23 mm right of the blade" read the wrong way round.)
SENSOR_OFFSET_MM: tuple[float, float | None] = (23.0, 44.0)
SENSOR_OFFSET_MEASURED = True


def usable_width_mm(tool: str, media_width_mm: float) -> float:
    """Usable width on the paper: what the tool reaches with the carriage at most X_JOG_MAX_MM.

    Blade 343 mm, pen 305 mm: both cover the whole 12 inch (304.8 mm) mat.
    """
    home_x = TOOL_HOME_OFFSET_MM.get(tool, (0.0, 0.0))[0]
    return min(media_width_mm, X_JOG_MAX_MM - home_x)


def summary() -> dict:
    """Everything the service view shows."""
    blade_x, blade_y = TOOL_HOME_OFFSET_MM['blade']
    pen_x, pen_y = TOOL_HOME_OFFSET_MM['pen']
    return {
        'x_travel_mm': X_TRAVEL_MM,
        'x_jog_max_mm': X_JOG_MAX_MM,
        'tools': {
            'blade': {'x_mm': blade_x, 'y_mm': blade_y, 'usable_width_mm': usable_width_mm('blade', 304.8)},
            'pen': {'x_mm': pen_x, 'y_mm': pen_y, 'usable_width_mm': usable_width_mm('pen', 304.8)},
        },
        'pen_to_blade_mm': pen_x - blade_x,
        'sensor': {
            'x_mm': SENSOR_OFFSET_MM[0],
            'y_mm': SENSOR_OFFSET_MM[1],
            'measured': SENSOR_OFFSET_MEASURED,
            'source': 'X von Vitro-Media-Lab/Cricut-Maker-Servo (am Maker 1 gemessen), Y wie die Werkzeuge',
        },
        'sensor_to_blade_mm': SENSOR_OFFSET_MM[0] - blade_x,
        'pen_to_sensor_mm': pen_x - SENSOR_OFFSET_MM[0],
    }
