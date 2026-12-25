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
- Job completion and cancel (2026-12-25, hardware feedback: pen and blade tests passed, status dot turns yellow while cutting, Cancel works). GRBL answers `ok` once a line is *queued*, not executed, so streaming ends while the machine still moves; the first version reported "Done" and hid Cancel at that point. `DeviceService.run_job()` now keeps the port after streaming and polls `?` until Idle. **Never send `!`, Ctrl-X or `$X` to this firmware:** a feed hold + soft reset during a job left the Maker with a red LED and no response (status `unknown`, pen stayed down) until a power cycle. Cancel therefore only stops sending, queues `G01Z0F10` behind the moves already in the planner and waits for Idle, so the pen keeps drawing the few queued segments before it lifts. Because GRBL acks on queueing and its planner holds 15 blocks (`planner.h`, `BLOCK_BUFFER_SIZE 15`), a shape with few long edges is queued completely at once and Cancel arrived too late (a rectangle was finished anyway). `plot()` therefore splits long straight X/Y moves into collinear pieces of at most `CricutMaker.max_move_mm` (2 mm, `split_long_moves()`), so the queue holds about 15 x 2 mm of travel at most. Trade-off: smaller = faster Cancel but more commands and possibly slower motion; the value still needs tuning on hardware.

Firmware status report (read from `references/cutcutgo-main/.../report.c`, confirmed by a job log): `<Run57986|MPos:0.000,0.000,0.000|F:0|Pn:P>`. The digits after the state are a debug print of `PORTG`, not a counter; `MPos` stays 0 even while moving, so no progress can be derived from `?`; no `Bf:` buffer field. Only Idle vs Run is usable.

Hardware result 2026-12-25: with splitting at 2 mm Cancel still did not act earlier. The user parked this as a known, minor limitation (the pen finishes the queued shape). Possible later directions: smaller `max_move_mm`, or a firmware change that exposes a safe flush.

## Mat load/eject

The machine's up/down button is handled in the firmware (`hal/button.c`, `grbl/protocol.c`, `motion_control.c: mc_mat_load_unload`) as a blind toggle: in Idle, press 1 feeds Y by 50 mm and sets `sys.mat_loaded`, press 2 moves back. It detects no mat (the README lists mat detection via the tool-holder colour sensor as open) and no serial command triggers it. The app does not know about a physical press, so do not combine both; the firmware moves behind the app's back.

**Y reference model (hardware finding 2026-12-25, derived from the firmware source and two observations).** The firmware does not track Y: `MPos` stays 0 because DC-motor moves do not update `sys_position`. Every `$H` (`mc_homing_cycle`, sent first thing by `CricutMaker.setup()`) runs `plan_sync_position()`, which makes the mat's *current physical position* the new Y=0. `plot()` ends with `G01Y0`, i.e. the mat returns to where it was at job start. Consequences, both seen on the machine: a first version that treated Y=0 as the free position (a) shifted every print by exactly the load distance, and (b) left the mat at the loaded position after a job while the app claimed "free", so "eject" (`G01Y0`) did nothing.

App implementation (`DeviceService.mat_move`, `POST /api/device/mat`, `MatPanel`):
- Load = relative move in by `load_mm` (default 10 mm, so the mat sits under the feed rollers); a no-op if already loaded. Eject = relative move back by the distance that was loaded, or by `load_mm` when the state is not known, so the button can never get stuck. Moves are relative to the tracked Y (`_pos_y`, reset to 0 after each job), the tool is raised first and the call returns once GRBL reports Idle.
- A job leaves the mat state unchanged (it returns to its start position). The job geometry is shifted back by the loaded distance (`mat_feed_mm()`, subtracted from the Y offset in `_stream_to_device`), because the job is relative to the loaded position; the old offsets (44 mm blade / 38,44 pen) were calibrated with the mat hand-placed. **Verified on hardware 2026-12-25: with the sign as implemented, load/eject work and the print lands where expected, so the old offsets were indeed calibrated without a loaded mat.**
- Cancel returns the mat to its pre-job position (`G01Y0`) only when `$H` already ran in that job (`CricutMaker.y_ref_job`); otherwise Y was never touched and is left alone.
- The panel always shows both buttons (the recommended one highlighted); the state is `unknown` after connect. Do not press the physical button in between: the firmware moves +-50 mm without telling the app.

Open follow-up: change the firmware so the physical button does the same (about 1 cm when no mat, full eject when a mat is in). That needs a rebuild with MPLAB X and flashing through the bootloader; the local firmware snapshot is `main`, the device reportedly runs release 1.0, so the matching source must be confirmed first. If the firmware never answers `?` the wait gives up after 8 silent polls and the job is reported done early.
- `DeviceService.status()` now queries GRBL with `?` (Idle→ready, Run/Jog/Home/Hold→moving, Alarm→error, otherwise `unknown`). The report format of the CutCutGo firmware is unverified; `CricutMaker.status()` itself still returns `ready` and `wait_for_ready()` relies on it.
- Serial access is serialized: all device operations go through `DeviceService._exclusive()` / `run_job()` and fail fast with 409 (`DeviceBusyError`) while a job owns the port. The job router no longer touches the driver directly.
- `tests/test_device.py` (10 tests) is stale: it expects `T1`/`T2` sequences that no longer match `set_tool()` (pen is `T0`), and its helper bypasses `__init__`. `test_tracer.py` has 2 failing tests. Both predate the safety work.

These points are recorded for safe follow-up; firmware-level behavior should be changed only with the matching source/release and a deliberate validation plan.

## Work log

- 2026-12-25: Mat load/eject confirmed on hardware (button, eject after job, job shift gone). Earlier the same day: pen and blade pass the pen test; status dot and Cancel work; Cancel run-out parked as a known minor issue.
- 2026-12-25: Added mat load/eject (backend endpoint, `MatPanel` in the sidebar, tests). Parked the Cancel run-out issue. Found in the firmware that the status report's `MPos` is always 0 and the digits after the state are a `PORTG` debug print; GRBL planner holds 15 blocks. Long X/Y moves are now split into 2 mm pieces.
- 2026-12-25: Safety pass on the backend: real job cancel (between commands, tool raised afterwards), port serialization with 409 on conflict, live GRBL status, `cancelled` flag in `JobResponse`, frontend Cancel no longer resets to idle before the device has stopped. New tests in `studio/backend/tests/test_safety.py`. Hardware validation outstanding.

- 2026-12-25: Fixed SVG parser integration in `studio/frontend/src/renderer/App.tsx`. The parser returns `{ paths, normOffsetX, normOffsetY }`; the UI had stored that object as if it were a path array. The UI now stores the path list and passes the normalization offset to the canvas. Raster imports reset the SVG-only offset.
- 2026-12-25: Reworked the root README to describe the current desktop app, documented the local reference snapshots, and ignored the downloaded reference trees/archives so large upstream assets are not added to the Studio repository accidentally.
- 2026-12-25: Compared the local CutCutGo firmware source with the Studio tool selection. Firmware `T0`/`T1` handling matches the app's pen/blade mapping. Fixed explicit job pressure values being ignored by `CricutMaker.setup()`; labeled the setting as Z-axis tool lowering in millimetres. A pen-only paper test is the next hardware check.
- 2026-12-25: Added `examples/pen-test.svg`, a small closed outline for the first manual pen test of the lowering setting.
- 2026-12-25: Recorded the user's product direction: build an independent Design-Space-like app around CutCutGo, incrementally.
- 2026-12-25: Added root-level `run.ps1` to check the local launch prerequisites and start the Electron development app. The launcher checks for the Electron binary and electron-vite command so a partial npm installation is reported clearly.
- 2026-12-25: Updated the launch path to use a project-local Python 3.11 environment. This avoids the global Python 3.13 installation trying to build the pinned Pydantic native dependency without the Visual C++ linker.
- 2026-12-25: Installed Python 3.11.9 and backend dependencies in `.venv`. The npm Electron downloader timed out against GitHub; installed frontend packages with `npm ci --ignore-scripts`, downloaded the official Electron 31.7.7 Windows archive with PowerShell, verified its SHA-256 against the package's `checksums.json`, and extracted it into the local Electron package. `npm run build` succeeds. These local dependencies are ignored by Git and must be installed again on another machine.
