from __future__ import annotations
import threading
from fastapi import APIRouter, HTTPException, Query

from studio.backend.models import CutJob, JobResponse
from studio.backend.device_service import get_device_service, DeviceBusyError, X_JOG_MAX_MM
from treecut.Treecut import JobCancelled
from studio.backend.optimizer_service import optimize_paths

router = APIRouter()

_cancel_event = threading.Event()
# Held for the whole duration of a device job; also tells /cancel whether one runs.
_job_guard = threading.Lock()

# Physical distance from GRBL home to the top-left corner of the paper/mat.
# Applied on top of the user's x/y_offset (which is paper-relative, 0 = paper corner).
_TOOL_HOME_OFFSET_MM: dict[str, tuple[float, float]] = {
    'blade': (0.0, 44.0),
    'pen':   (38.0, 44.0),
}

# Usable width on the paper: the part of the mat the tool reaches, i.e. the carriage's range
# (0 .. X_JOG_MAX_MM = 343 mm, end stop at 345 mm, measured 2026-12-29) minus the tool's offset.
# Blade (offset 0): 343 mm, pen (sits 38 mm left of the blade): 305 mm; both cover the whole
# 12 inch (304.8 mm) mat. Until 2026-12-29 this was Cricut's 11.5 inch (292.1 mm).
def usable_width_mm(tool: str, media_width_mm: float) -> float:
    home_x = _TOOL_HOME_OFFSET_MM.get(tool, (0.0, 0.0))[0]
    return min(media_width_mm, X_JOG_MAX_MM - home_x)


def _clip_box(tool: str, media_width_mm: float, media_height_mm: float,
              mat_feed_mm: float) -> tuple[float, float]:
    """Clip limits in machine coordinates (the driver clips after adding the offset).

    The paper area [0, width] x [0, height] of the active tool, shifted by the
    tool's home offset and by a mat the app pulled in.
    """
    home_x, home_y = _TOOL_HOME_OFFSET_MM.get(tool, (0.0, 0.0))
    width = home_x + usable_width_mm(tool, media_width_mm)
    height = home_y - mat_feed_mm + media_height_mm
    return width, height


def _run_cut_job(job: CutJob, dry_run: bool) -> dict:
    optimized = optimize_paths(job.paths, job.settings)
    path_tuples = [[(pt[0], pt[1]) for pt in path] for path in optimized]

    svc = get_device_service()

    def run(device):
        if not dry_run:
            svc.apply_speed(device, job.settings.speed_mode)
        return _stream_to_device(device, job, path_tuples, dry_run, svc.mat_feed_mm())

    return svc.run_job(run, _cancel_event)


def _stream_to_device(device, job: CutJob, path_tuples, dry_run: bool,
                      mat_feed_mm: float = 0.0) -> dict:
    s = job.settings
    # setup() confirmed parameters from CricutMaker.setup() signature:
    # media, speed, pressure, toolholder, pen, autoblade, depth,
    # bladediameter, sw_clipping, sharpencorners
    device.setup(
        media=s.media,
        speed=s.speed if s.speed > 0 else None,
        pressure=s.pressure if s.pressure > 0 else None,
        toolholder=1 if s.tool == "blade" else 0,
        pen=(s.tool == "pen"),
        autoblade=(s.tool == "blade"),
        depth=s.depth if s.depth >= 0 else None,
        bladediameter=s.blade_diameter,
        sw_clipping=s.sw_clipping,
        sharpencorners=s.sharpen_corners,
    )
    # Travel height: the media presets lift only 2 mm, which let the pen touch the
    # paper on some travel moves. Never above Z0 (fully up).
    lowered = float(getattr(device, "pressure", s.lift))
    device.clearance = max(0.0, min(s.lift, lowered))

    home_x, home_y = _TOOL_HOME_OFFSET_MM.get(s.tool, (0.0, 0.0))
    clip_w, clip_h = _clip_box(s.tool, s.media_width_mm, s.media_height_mm, mat_feed_mm)
    # The driver replaces the media width by hardware['width_mm'] (206 mm, which
    # cut off everything right of 168 mm with the pen). Use the real width instead.
    hw = getattr(device, "hardware", None)
    if isinstance(hw, dict):
        device.hardware = {**hw, "width_mm": clip_w}

    # plot() confirmed parameters from CricutMaker.plot() signature:
    # pathlist, mediawidth, mediaheight, offset, bboxonly, endposition
    bbox = device.plot(
        pathlist=path_tuples,
        mediawidth=clip_w,
        mediaheight=clip_h,
        # '$H' makes the mat's current position Y=0, so a mat the app pulled in
        # by mat_feed_mm would shift the job by that much: shift it back.
        offset=(s.x_offset + home_x, s.y_offset + home_y - mat_feed_mm),
        bboxonly=dry_run,
        endposition="below",
    )
    return bbox


@router.post("/preview", response_model=JobResponse)
def job_preview(job: CutJob) -> JobResponse:
    try:
        optimized = optimize_paths(job.paths, job.settings)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    return JobResponse(success=True, message="Preview ready", optimized_paths=optimized)


@router.post("/send", response_model=JobResponse)
def job_send(
    job: CutJob,
    dry_run: bool = Query(default=False),
) -> JobResponse:
    svc = get_device_service()
    if not svc.is_connected() and not dry_run:
        raise HTTPException(
            status_code=409,
            detail="Device not connected. POST /api/device/connect first.",
        )

    if dry_run and not svc.is_connected():
        optimized = optimize_paths(job.paths, job.settings)
        return JobResponse(
            success=True,
            message="Dry-run complete (device not connected — only path optimization applied)",
            optimized_paths=optimized,
        )

    if not _job_guard.acquire(blocking=False):
        raise HTTPException(status_code=409, detail="A job is already running")
    # A cancel pressed while optimizing is still honoured: the driver checks
    # the event before its first command.
    _cancel_event.clear()
    try:
        bbox = _run_cut_job(job, dry_run)
    except DeviceBusyError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except JobCancelled:
        return JobResponse(success=False, cancelled=True, message="Job cancelled: machine stopped, tool raised. Re-homing is recommended.")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        _job_guard.release()

    return JobResponse(success=True, message="Job complete", bbox=bbox)


@router.post("/cancel")
def job_cancel() -> dict:
    """Ask the running job to stop before its next device command.

    The move already acknowledged by the machine finishes; the tool is then
    raised. Has no effect when no job is running.
    """
    running = _job_guard.locked()
    if running:
        _cancel_event.set()
    return {"cancelled": True, "job_running": running}
