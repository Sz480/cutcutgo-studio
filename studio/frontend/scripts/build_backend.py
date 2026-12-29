"""Freeze the Python backend into a stand-alone folder for the packaged app (PyInstaller).

    python scripts/build_backend.py        (from studio/frontend, with the project's .venv Python)

Writes build/backend/treecut-backend/ (treecut-backend.exe on Windows), which electron-builder
copies into the app's resources. The target machine needs no Python. Build on the platform you
package for (Windows on Windows, macOS on macOS): PyInstaller does not cross-compile.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

FRONTEND = Path(__file__).resolve().parent.parent
REPO = FRONTEND.parent.parent
OUT = FRONTEND / "build" / "backend"
WORK = FRONTEND / "build" / "pyinstaller"


def main() -> int:
    shutil.rmtree(OUT, ignore_errors=True)
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm", "--clean", "--onedir",
        "--name", "treecut-backend",
        "--distpath", str(OUT),
        "--workpath", str(WORK),
        "--specpath", str(WORK),
        "--paths", str(REPO),
        # uvicorn picks its loop/protocol implementations by name at run time
        "--collect-submodules", "uvicorn",
        "--collect-submodules", "studio.backend",
        "--collect-submodules", "treecut",
        "--collect-all", "vtracer",
        "--hidden-import", "multipart",
        str(REPO / "studio" / "backend" / "run_backend.py"),
    ]
    print(" ".join(cmd))
    return subprocess.call(cmd, cwd=REPO)


if __name__ == "__main__":
    raise SystemExit(main())
