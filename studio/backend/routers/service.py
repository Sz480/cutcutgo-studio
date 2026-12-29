"""Service screen: servo settings ($VG, $VP)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from pydantic import BaseModel, Field

from studio.backend import geometry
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




@router.get("/geometry")
def machine_geometry() -> dict:
    """Travel, tool and sensor offsets (studio/backend/geometry.py); needs no connection."""
    return geometry.summary()
