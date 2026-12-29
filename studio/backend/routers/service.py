"""Service screen: servo settings, test moves, job analysis, encoder error counters."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from typing import Optional

from pydantic import BaseModel, Field

from studio.backend import grbl_protocol as gp
from studio.backend.device_service import DeviceBusyError, get_device_service

router = APIRouter()


class AxisParams(BaseModel):
    d0: float = Field(ge=0, le=40)
    kff: float = Field(ge=0, le=10)
    kp: float = Field(ge=0, le=5)
    ki: float = Field(ge=0, le=1)


class ServoParams(BaseModel):
    x: AxisParams
    y: AxisParams


class ServoMode(BaseModel):
    servo: bool = True
    drive: Optional[str] = Field(default=None, pattern="^(burst|servo|vitro)$")


class Limits(BaseModel):
    vx: float = Field(ge=5, le=250)
    vy: float = Field(ge=5, le=150)
    ax: float = Field(ge=50, le=3000)
    ay: float = Field(ge=50, le=3000)
    umax: float = Field(ge=20, le=80)


class SpeedOverride(BaseModel):
    factor: Optional[float] = Field(default=None, ge=0.5, le=8)


class TestMove(BaseModel):
    axis: str = Field(pattern="^[xy]$")
    distance_mm: float = Field(gt=0, le=90)
    speed: float = Field(ge=gp.VS_SPEED[0], le=gp.VS_SPEED[1])
    accel: float = Field(ge=gp.VS_ACCEL[0], le=gp.VS_ACCEL[1])


class JobLogArm(BaseModel):
    armed: bool


def _call(fn, *args):
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Maschine nicht verbunden")
    try:
        return fn(*args)
    except DeviceBusyError:
        raise HTTPException(status_code=409, detail="Maschine ist beschäftigt")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.get("/servo")
def servo_get() -> dict:
    svc = get_device_service()
    return {"settings": _call(svc.read_servo), "defaults": gp.DEFAULT_SERVO}


@router.post("/servo")
def servo_set(p: ServoParams) -> dict:
    svc = get_device_service()
    return {"settings": _call(svc.set_servo_params, p.x.model_dump(), p.y.model_dump())}


@router.post("/servo/defaults")
def servo_defaults() -> dict:
    svc = get_device_service()
    return {"settings": _call(svc.set_servo_params, gp.DEFAULT_SERVO["x"], gp.DEFAULT_SERVO["y"])}


@router.get("/limits")
def limits_get() -> dict:
    svc = get_device_service()
    rel = svc.firmware.get("release") if svc.firmware else None
    return {**_call(svc.read_limits), "defaults": gp.default_limits(rel), "base_speed": gp.BASE_SPEED_MM_S}


@router.post("/limits")
def limits_set(p: Limits) -> dict:
    svc = get_device_service()
    return _call(svc.set_limits, p.model_dump())


@router.post("/limits/defaults")
def limits_defaults() -> dict:
    svc = get_device_service()
    rel = svc.firmware.get("release") if svc.firmware else None
    return _call(svc.set_limits, gp.default_limits(rel))


@router.post("/speed-override")
def speed_override(p: SpeedOverride) -> dict:
    svc = get_device_service()
    return _call(svc.set_speed_override, p.factor)


@router.post("/servo/mode")
def servo_mode(m: ServoMode) -> dict:
    svc = get_device_service()
    return {"settings": _call(svc.set_servo_mode, m.servo, m.drive)}


@router.post("/test-move")
def test_move(t: TestMove) -> dict:
    limit_mm = gp.VS_MAX_COUNTS[t.axis] / gp.COUNTS_PER_MM[t.axis]
    if t.distance_mm > limit_mm:
        raise HTTPException(status_code=422, detail=f"Höchstens {limit_mm:.1f} mm auf {t.axis.upper()}")
    svc = get_device_service()
    return _call(svc.servo_test, t.axis, t.distance_mm, t.speed, t.accel)


@router.get("/counters")
def counters() -> dict:
    svc = get_device_service()
    return {"counters": _call(svc.read_counters)}


@router.get("/joblog")
def joblog_get() -> dict:
    svc = get_device_service()
    return {"armed": svc.joblog_armed, "last": svc.last_joblog}


@router.post("/joblog")
def joblog_arm(a: JobLogArm) -> dict:
    svc = get_device_service()
    if a.armed and svc.is_connected() and not svc.servo_firmware:
        raise HTTPException(status_code=409, detail="Firmware ohne Servoantrieb")
    svc.joblog_armed = a.armed
    return {"armed": svc.joblog_armed, "last": svc.last_joblog}
