# Project context and handover

This file gives future contributors and coding models a compact map of the current project and the reasons behind important decisions.

## Product direction

The long-term goal is an independent desktop design app with a workflow comparable to Cricut Design Space: create or import artwork, prepare it, preview the work area, and control the machine. The Cricut Maker is driven through the open CutCutGo firmware. Build toward that goal in small, usable increments, using the physical Maker to validate device behavior when a test is needed.

## Architecture

1. Electron hosts the React/TypeScript UI in `studio/frontend/`.
2. The Electron main process starts the local Python backend (`studio/backend/main.py`), preferring the project-local `.venv` interpreter.
3. SVG files are parsed in the frontend into millimetre-coordinate paths. PNG/JPEG files are traced by the backend with Pillow and vtracer.
4. The backend orders paths with the existing `cutcutgo` strategies and sends jobs through `cutcutgo.Cutcutgo.CricutMaker` over the USB serial connection.
5. `Inkscape-Extension/` is a separate host application integration and a useful behavior reference.

## Reference sources

The upstream source snapshots are kept locally under `references/` and excluded from commits. Their URLs, snapshot names and firmware-version caveat are recorded in [`../references/README.md`](../references/README.md). The device is reported to run release 1.0; the Studio README also contains the previously recorded build identifier `972f570`. The local firmware archive is from `main`, so confirm a command against the release source before relying on it for hardware changes.

## Current hardware integration risks

- The frontend exposes a speed setting that the Python driver's `setup()` still ignores. Its mapping to CutCutGo's GRBL feed rate needs to be established before enabling it.
- The job cancel endpoint sets an event, but the active device plot does not check it while sending commands. The current Cancel control must not be treated as a verified hardware stop.
- `CricutMaker.status()` currently reports `ready` without querying the machine. Do not rely on it to establish that the cutter is idle.
- Device I/O uses both `DeviceService` methods and direct access to the driver from the job router. Review command serialization before adding concurrent controls or live status polling.

These points are recorded for safe follow-up; firmware-level behavior should be changed only with the matching source/release and a deliberate validation plan.

## Work log

- 2026-12-25: Fixed SVG parser integration in `studio/frontend/src/renderer/App.tsx`. The parser returns `{ paths, normOffsetX, normOffsetY }`; the UI had stored that object as if it were a path array. The UI now stores the path list and passes the normalization offset to the canvas. Raster imports reset the SVG-only offset.
- 2026-12-25: Reworked the root README to describe the current desktop app, documented the local reference snapshots, and ignored the downloaded reference trees/archives so large upstream assets are not added to the Studio repository accidentally.
- 2026-12-25: Compared the local CutCutGo firmware source with the Studio tool selection. Firmware `T0`/`T1` handling matches the app's pen/blade mapping. Fixed explicit job pressure values being ignored by `CricutMaker.setup()`; labeled the setting as Z-axis tool lowering in millimetres. A pen-only paper test is the next hardware check.
- 2026-12-25: Added `examples/pen-test.svg`, a small closed outline for the first manual pen test of the lowering setting.
- 2026-12-25: Recorded the user's product direction: build an independent Design-Space-like app around CutCutGo, incrementally.
- 2026-12-25: Added root-level `run.ps1` to check the local launch prerequisites and start the Electron development app. The launcher checks for the Electron binary and electron-vite command so a partial npm installation is reported clearly.
- 2026-12-25: Updated the launch path to use a project-local Python 3.11 environment. This avoids the global Python 3.13 installation trying to build the pinned Pydantic native dependency without the Visual C++ linker.
