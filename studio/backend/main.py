from __future__ import annotations
import sys
from pathlib import Path

# Make repo-root importable so the 'treecut' driver package is on the path
_REPO_ROOT = Path(__file__).parent.parent.parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from studio.backend.routers import device, media, job, import_file, service

APP_VERSION = "1.0.0"


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    from studio.backend.device_service import get_device_service
    svc = get_device_service()
    svc.disconnect()


app = FastAPI(title="Treecut Studio API", version=APP_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "app://.", "file://"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(device.router, prefix="/api/device", tags=["device"])
app.include_router(media.router, prefix="/api/media", tags=["media"])
app.include_router(job.router, prefix="/api/job", tags=["job"])
app.include_router(import_file.router, prefix="/api/import", tags=["import"])
app.include_router(service.router, prefix="/api/service", tags=["service"])


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": APP_VERSION}


@app.post("/api/shutdown")
def shutdown() -> dict:
    """End this backend (called by the app on close and before it starts a new backend).

    The server listens on 127.0.0.1 only. The serial port is closed first, then the process
    exits shortly after this reply is sent.
    """
    import os
    import threading

    from studio.backend.device_service import get_device_service

    def _exit() -> None:
        try:
            get_device_service().disconnect()
        finally:
            os._exit(0)

    threading.Timer(0.3, _exit).start()
    return {"status": "shutting down"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("studio.backend.main:app", host="127.0.0.1", port=8765, reload=False)
