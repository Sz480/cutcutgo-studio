from __future__ import annotations
from enum import Enum
from typing import Literal, Optional
from pydantic import BaseModel, Field

# Coordinate types (all values in millimetres)
Point = list[float]   # [x_mm, y_mm]
Path = list[Point]    # ordered sequence of points forming one stroke
PathList = list[Path] # collection of strokes


class TraceMode(str, Enum):
    silhouette = "silhouette"
    color      = "color"


class TraceParams(BaseModel):
    mode:           TraceMode = TraceMode.silhouette
    threshold:      int   = Field(default=128, ge=0, le=255)
    num_colors:     int   = Field(default=4, ge=2, le=8)
    smoothness:     float = Field(default=1.0, ge=0.0, le=10.0)
    media_width_mm: float = Field(default=304.8, gt=0)


class ColorLayer(BaseModel):
    color: str
    paths: PathList


class TraceResult(BaseModel):
    paths:  PathList
    layers: list[ColorLayer] = []


class CutSettings(BaseModel):
    media: int = Field(default=1, ge=1, le=11, description="Media preset ID (1–11)")
    tool: str = Field(default="blade", description="'blade' or 'pen'")
    speed: int = Field(default=3, ge=0, le=10, description="Unused by the CutcutGo firmware; kept for old saved settings")
    speed_mode: Literal["slow", "normal", "fast"] = Field(default="normal", description="Job speed: $VF 0.8 / 1.0 / 1.2")
    pressure: float = Field(default=0.0, ge=0, le=18, description="Tool lowering position on GRBL Z axis in mm; 0 = media default")
    depth: int = Field(default=-1, ge=-1, le=10, description="Autoblade depth; -1 = media default")
    blade_diameter: float = Field(default=0.9, ge=0, le=2.3, description="Physical blade diameter mm")
    multipass: int = Field(default=1, ge=1, le=8, description="Number of repeat cuts")
    overcut: float = Field(default=0.5, ge=0, description="Extra mm at path end for closed paths")
    strategy: str = Field(default="mintravel", description="mintravel | mintravelfull | matfree | zorder")
    x_offset: float = Field(default=0.0, description="X offset in mm added to all paths")
    y_offset: float = Field(default=0.0, description="Y offset in mm added to all paths")
    media_width_mm: float = Field(default=304.8, description="Media width in mm (12 inch = 304.8)")
    media_height_mm: float = Field(default=609.6, description="Media height in mm (24 inch = 609.6)")
    sharpen_corners: bool = Field(default=False, description="Lift blade at sharp corners")
    reverse_toggle: bool = Field(default=False, description="Alternate cut direction each pass")
    sw_clipping: bool = Field(default=True, description="Clip paths to media bounds in software")


class CutJob(BaseModel):
    paths: PathList = Field(description="Cut paths — list of strokes, each a list of [x_mm, y_mm] points")
    settings: CutSettings = Field(default_factory=CutSettings)


class JobResponse(BaseModel):
    success: bool
    message: str
    cancelled: bool = False
    bbox: Optional[dict] = None
    optimized_paths: Optional[PathList] = None


class DeviceStatus(BaseModel):
    connected: bool
    status: str  # "ready" | "moving" | "not_found" | "error" | "unknown"
    version: Optional[str] = None
    port: Optional[str] = None
    firmware_build: Optional[int] = None
    servo: bool = False                  # firmware with servo drive (build >= 26122724)
    servo_settings: Optional[dict] = None  # parsed $VG: x/y params, speed_factor, servo_enabled


class MediaPreset(BaseModel):
    id: int
    name: str
    default_pressure: float
    default_clearance: float


class JogRequest(BaseModel):
    dx_mm: float
    dy_mm: float


class ToolRequest(BaseModel):
    action: str  # "up" | "pen" | "blade"


class MotionTestRequest(BaseModel):
    pattern: str = Field(default="diagonal", description="x | y | diagonal | stairs")
    length_x_mm: float = Field(default=60.0, gt=0, le=120)
    length_y_mm: float = Field(default=30.0, gt=0, le=60)
    feed: int = Field(default=1500, ge=1500, le=5000, description="Firmware clamps F to 1500..5000")
    step_mm: float = Field(default=0.5, ge=0.1, le=5.0, description="Stair size for 'stairs'")
    repeats: int = Field(default=2, ge=1, le=5)


class MatRequest(BaseModel):
    action: str  # "load" | "eject"
    load_mm: float = Field(default=10.0, gt=0, le=50, description="How far 'load' pulls the mat in")


class PositionResponse(BaseModel):
    x_mm: float
    y_mm: float
    tool_state: str  # "up" | "pen" | "blade"
    mat_state: str = "unknown"  # "out" | "loaded" | "unknown"
    mat_feed_mm: float = 0.0
