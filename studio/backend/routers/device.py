from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from studio.backend.models import DeviceStatus, JogRequest, MoveRequest, ToolRequest, PositionResponse, MatRequest
from studio.backend.device_service import get_device_service, DeviceBusyError

router = APIRouter()


@router.get("/status", response_model=DeviceStatus)
def device_status() -> DeviceStatus:
    svc = get_device_service()
    if not svc.is_connected():
        return DeviceStatus(connected=False, status="not_found")
    return _status(svc)


def _status(svc) -> DeviceStatus:
    state = svc.status()   # first: it may read the firmware info again (after the warm-up)
    fw = svc.firmware or {}
    return DeviceStatus(
        connected=True,
        status=state,
        version=svc.version(),
        port=svc.port,
        firmware_build=fw.get("build"),
        firmware_version=fw.get("release"),
        mat_firmware=svc.mat_firmware,
        sensor_firmware=svc.sensor_firmware,
        servo=svc.servo_firmware,
        servo_settings=svc.servo_settings,
    )


@router.post("/connect", response_model=DeviceStatus)
def device_connect() -> DeviceStatus:
    svc = get_device_service()
    try:
        svc.connect()
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return _status(svc)


@router.post("/disconnect")
def device_disconnect() -> dict:
    try:
        get_device_service().disconnect()
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"disconnected": True}


@router.post("/jog")
def device_jog(req: JogRequest) -> dict:
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    try:
        svc.jog(req.dx_mm, req.dy_mm)
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return svc.get_position()


@router.post("/move")
def device_move(req: MoveRequest) -> dict:
    """Move to an absolute position (machine coordinates, mm), tool up."""
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    try:
        svc.move_to(req.x_mm, req.y_mm)
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return svc.get_position()


@router.post("/home")
def device_home() -> dict:
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    try:
        svc.home()
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return svc.get_position()


@router.post("/tool")
def device_tool(req: ToolRequest) -> dict:
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    if req.action not in ("up", "pen", "blade"):
        raise HTTPException(status_code=422, detail="action must be 'up', 'pen', or 'blade'")
    try:
        svc.set_tool(req.action)
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return svc.get_position()


class SensorRequest(BaseModel):
    range_high: bool


class LightRequest(BaseModel):
    on: bool


def _call(fn, *args):
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    try:
        return fn(svc, *args)
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/sensor")
def device_sensor() -> dict:
    """Carriage colour sensor: red, green, blue counts ('$SN', firmware 1.2.0+)."""
    return _call(lambda s: s.read_sensor())


@router.post("/sensor")
def device_sensor_range(req: SensorRequest) -> dict:
    """Switch the sensor's full scale (375 / 10000 lux) and read once."""
    return _call(lambda s: s.read_sensor(req.range_high))


@router.post("/light")
def device_light(req: LightRequest) -> dict:
    """Light under the carriage on/off ('$LIGHT', firmware 1.2.0+)."""
    return {"on": _call(lambda s: s.set_light(req.on))}


@router.post("/mat")
def device_mat(req: MatRequest) -> dict:
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    if req.action not in ("load", "eject"):
        raise HTTPException(status_code=422, detail="action must be 'load' or 'eject'")
    try:
        svc.mat_move(req.action, req.load_mm)
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return svc.get_position()


@router.post("/reset-position")
def device_reset_position() -> dict:
    svc = get_device_service()
    try:
        svc.reset_position()
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return svc.get_position()


@router.get("/position", response_model=PositionResponse)
def device_position() -> PositionResponse:
    return PositionResponse(**get_device_service().get_position())


@router.get("/log")
def device_log() -> dict:
    return {"entries": get_device_service().get_log()}


class RawCommandRequest(BaseModel):
    cmd: str

@router.post("/raw")
def device_raw(req: RawCommandRequest) -> dict:
    svc = get_device_service()
    if not svc.is_connected():
        raise HTTPException(status_code=409, detail="Device not connected")
    try:
        svc.send_raw(req.cmd)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return {"sent": req.cmd}
