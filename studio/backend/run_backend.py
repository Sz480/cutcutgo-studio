"""Entry point of the packaged backend (PyInstaller, see studio/frontend/scripts/build_backend.py).

In development Electron runs `python -m studio.backend.main` instead.
"""
from __future__ import annotations

import uvicorn

from studio.backend.main import app

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765, reload=False, log_level="info")
