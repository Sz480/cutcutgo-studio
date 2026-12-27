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

## Motor noise when X and Y move together (investigation started 2026-12-25)

Symptom (user): each axis alone runs quietly; coupled X+Y moves rattle loudly, mostly from the tool unit (X carriage). The original Cricut software did not. The firmware README lists this as an open issue ("drive DC motors with a PID-based algorithm ... reduce vibrations when X and Y axes are driven together").

What the firmware source (`references/cutcutgo-main`, `main`; the installed release may be older, version unverified) does, from `grbl/grbl/stepper.c` and `hal/motor.c`:
- The machine has DC motors with optical encoders, not steppers. GRBL's step generator and velocity planner are replaced by a custom Bresenham loop (`st_prep_buffer` / `st_execute_next_step`): per GRBL step it commands **one** motor burst, alternating X and Y. The planner's acceleration profile is not used.
- One burst (`hal_motor_step`) drives the motor at a fixed PWM (`HAL_MOTOR_SPEED_X` 2000, `_Y` 1500) until 8 encoder counts are reached, then brakes (`hal_motor_update_encoder_state`). No closed-loop speed control.
- The pause between bursts is a timer interval computed only from the programmed feed rate: `step_dtx = ceil(60000 / (F * 11.76))`, `step_dty = ceil(60000 / (F * 29.14))`, with F clamped to **1500..5000 mm/min** (`STEPPER_FEEDRATE_MIN/MAX`). The app sends `F10`, so every move runs at the 1500 minimum (dtx 4 ms, dty 2 ms, integer-rounded).
- Hypothesis (not yet verified): a single axis gets a burst every dtx, roughly continuous motion; in a coupled move the timer is re-armed with the interval of whichever axis stepped last, so each motor's bursts become slower and irregular, and the heavy X carriage repeatedly starts and brakes hard. Higher F shortens the intervals and may make coupled motion more continuous, at the risk of path distortion because the axes then run at their own motor speed.
- Side effect to check: the 2 mm move splitting (for Cancel) turns one diagonal into many blocks; raw-terminal moves are not split, which allows an A/B test.

Measured (user, raw terminal, tool up, noise 1 = quiet .. 5 = rattling): X only F1500 = 1; Y only F1500 = 1; coupled `G01X100Y30` F1500 = 4, F2500 = 4, F5000 = 5. **A higher feed rate does not help (it makes it louder), so the interval hypothesis is refuted; the noise comes from alternating the two motors inside one coupled move.** Each axis alone is quiet.

Idea being tested: replace coupled diagonal moves by a staircase of short single-axis moves (deviation from the line <= the stair size). It also keeps the planner queue short, which would help Cancel. Test tool: sidebar panel *Motortest* (`POST /api/job/motion-test`, `studio/backend/motion_test.py`): homes, then runs X / Y / diagonal / stairs round trips (60 x 30 mm, relative G91, G90 restored afterwards), stoppable. If stairs are quieter: add a stair-step stage to `plot()` next to `split_long_moves()` and judge pen line quality. If not: the real fix is in the firmware (continuous per-axis drive with encoder feedback; needs MPLAB X + XC32 and flashing).

### Update: where the noise comes from, and the firmware route (2026-12-25)

More measurements (noise 1..5): `G01X100F5000` = 1 (X alone is quiet even at maximum speed), `G01X100Y5F1500` = 1 (X dominant, Y a minor axis), `G01X5Y30F1500` = **5** (Y dominant, X a minor axis). Together with the earlier 100 x 30 mm move (4) the noise appears when the heavy X/tool carriage is the *minor* axis: it then receives sparse, isolated full-power bursts (kick + brake each), which rattle. Isolated Y bursts (light mat motor) are not audible. Consequence: a better burst cadence alone will not make slow minor-axis motion smooth; the X motor needs a proportional drive (PWM matched to the wanted speed, encoder feedback) instead of 8-count full-power bursts. The "stairs" test pattern (single-axis moves) was rejected by the user as impractical.

Firmware facts verified locally:
- The user downloaded release 1.0 (`firmware/backup/cutcutgo-1.0.zip`/`.tar.gz`, `Cutcutgo_maker1_bootloader_app.uf2`, `Cutcutgo_maker1_standalone_app.hex`; the folder is git-ignored). Extracted to `references/cutcutgo-1.0-src/`: **`cutcutgo.X` is byte-identical to the `main` snapshot in `references/cutcutgo-main/`** (0 differing files), so the source read above matches release 1.0.
- The UF2 is valid: 537 blocks, family `0x4d414b52`, base `0x1d010000`, 137 KB payload, reports `Grbl 1.1h`. It is the rollback image; flashing needs no programmer (bootloader mode: hold Power + Pause while powering on, copy the UF2 to the "CutcutGo" drive).
- Build: MPLAB X project, XC32 4.20, PIC32MX470F512L, configuration `cutcutgo_bl` for the bootloader variant. Upstream builds in GitHub Actions with `Rockman18/ghactions-mplabx@master`. Reviewed: a tiny unvetted fork; its Dockerfile installs MPLAB X 6.15 + XC32 4.35 from Microchip over HTTPS without checksum verification, from an unpinned `ubuntu:latest`, and `build.sh` runs `prjMakefilesGenerator.sh` + `make CONF=...`. Do not use it unpinned; either pin a reviewed commit or write our own workflow/Dockerfile (note it builds with XC32 4.35 while the project file says 4.20: compare against the official UF2).
- Stepper timing uses one timer slot with 1 ms resolution (`timer_create_timer(1, ...)`), so `step_dtx/dty` are ceil'ed to whole milliseconds.
- License: firmware is MIT, Studio is GPLv2 (compatible; keep the MIT notice if the source is vendored).

**Decision 2026-12-25:** the firmware lives in this repository under `firmware/` (see `firmware/README.md`); it is built with MPLAB X on the user's private notebook, not in CI, so the reviewed-action question above is moot for now. Imported without `nbproject/private/` (personal data); tools: `firmware/tools/uf2tool.py` (hex->UF2, info, compare; its test builds the official UF2 back from a HEX and matches it byte for byte).

Plan: (0) build the unmodified source and compare with the official UF2; (1) replace burst driving by per-axis proportional drive with encoder feedback (needs a look at the PWM period/resolution in `hal/motor.c`); (2) protocol work: real MPos, buffer state, safe queue flush, mat commands + physical button behaviour, no Y re-zero on `$H`, version string. Open decisions: firmware inside this repo (`firmware/`) or a fork; CI on GitHub vs local MPLAB X.

Motor drive facts for the firmware redesign (read from `firmware/cutcutgo.X/src/hal/`, 2026-12-25): SYS_FREQ 96 MHz; the motor PWM is Timer 2 at **20 kHz with PR2 = 2400** (inaudible, ~11 bit duty resolution); `hal_motor_set_speed()` writes the duty register (`OCxRS`) directly; the H-bridge is driven in slow-decay mode (one input high, the other PWM'd), STOP = brake (both high). Today X runs bursts at `HAL_MOTOR_SPEED_X` 2000, Y at 1500. **Correction (2026-12-27):** the bridge drives while the PWM pin is *low* (`in1 = Vcc, in2 = PWM`, pin high until `TMR2 == OCxRS`), so the effective drive is `1 - value/2400`: X = 17 %, Y = 37.5 %, and a larger value means a *weaker* drive (see `firmware/DEVLOG.md`, Build 3). So proportional drive needs no hardware change. The encoder gives 8 counts per GRBL step (X about 94 counts/mm, Y about 233 counts/mm), counted in a change-notification ISR; Timer 1 gives a 1 kHz tick (usable as control tick; timer slots have 1 ms granularity). **Trap:** `hal_motor_stall_detection()` runs every ms and declares a hard limit when a DRIVEN motor shows no encoder progress between two ticks; a slowly crawling minor axis (X can be below 0.2 counts per ms) would trigger it falsely, so the stall check must be reworked together with the drive. Z (tool motor) uses the same burst mechanism and can stay unchanged at first.

Toolchain on the user's private notebook (2026-12-25): MPLAB X IDE 6.20 (do not update), XC32 **v4.45** (project file asks for v4.20, the official firmware was built with 4.35), configuration `cutcutgo_bl`. A byte-identical match with the official UF2 is therefore not expected.

## Handover and next steps (end of 2026-12-25)

**State.** Studio app: safe job cancel, serialized device access, live status, mat load/eject, motor listening test: all confirmed on the machine (see work log). Firmware: source vendored in `firmware/`, builds reproducibly with XC32 4.45 (headless `firmware/tools/build.py`, validated byte-identical to MPLAB X), **nothing flashed yet**; the machine still runs the official release 1.0.

**Update 2026-12-27:** steps 1 and 2 are done. Notebook hash matched, the unmodified build is flashed and behaves like the original (m5 = 5), see `firmware/DEVLOG.md` Build 1d. UF2 files for flashing live in `firmware/releases/` (built here, committed, drag onto the CutcutGo drive on the notebook; `0_official-1.0_ROLLBACK.uf2` is the rollback). Open: step 3.

**Original plan, in this order**
1. On the private notebook: `git pull`, build in MPLAB X (config `cutcutgo_bl`, DFP 1.5.259) and run `Get-FileHash` on the hex. Expected with XC32 4.45 + DFP 1.5.259: `beb7d6a14e8f47350ea165dffbfcaeedf3680e7d11197727270e4442ec593478`. If it differs, find out why (compiler or pack) before anything else.
2. Convert to UF2 (`uf2tool.py hex2uf2`, relative paths work now), compare with the official image, then **flash the unmodified build** (steps and rollback in `firmware/README.md`). Check LED white, app connects, Home/jog/tool/mat/pen rectangle work, and measurements m1..m5 from `firmware/DEVLOG.md` (m5 must still rattle: same behaviour as the official firmware). Record the result in `firmware/DEVLOG.md`.
3. Only then change firmware, in small flashed steps: (a) build id (date/time) in the `$I` version line, and make the Studio raw terminal show the device's replies; (b) cheap experiments: `HAL_MOTOR_SPEED_X` 2000 -> about 1200, and burst size 8 -> 2 encoder counts (see the motor facts above); (c) if not enough: motor identification (PWM step response logged per ms), Python simulation, per-axis 1 kHz controller with feed-forward and minimum duty, rework `hal_motor_stall_detection()` at the same time; (d) protocol work (real MPos, buffer state, safe queue flush, mat commands and physical button behaviour, no Y re-zero on `$H`).

**Parked / known.** Cancel run-out after the click (queued moves finish; parked by the user). The Studio speed setting is still ignored; the firmware clamps F to 1500..5000 mm/min. 12 stale tests: 10 in `studio/backend/tests/test_device.py` (expect `T1`/`T2` instead of `T0`), 2 in `test_tracer.py`.

**Environment.** Work PC: MPLAB X 6.35, XC32 at `C:\Program Files\Microchip\xc32\v4.45`, DFP 1.5.259 extracted to `firmware/backup/PIC32MX_DFP-1.5.259` (git-ignored with the rollback UF2 and release downloads). Notebook: MPLAB X 6.20, XC32 4.45, builds and flashes. Build here: `python firmware/tools/build.py --xc32 "C:/Program Files/Microchip/xc32/v4.45" --dfp firmware/backup/PIC32MX_DFP-1.5.259`.

**Housekeeping.** MPLAB X rewrites five tracked files under `firmware/cutcutgo.X/nbproject/` (host paths, line endings) on every IDE build; never commit them (`git restore firmware/cutcutgo.X/nbproject`). They are modified in the work PC's tree at this moment on purpose. Rollback image: `firmware/backup/Cutcutgo_maker1_bootloader_app.uf2`; bootloader mode = hold Power + Pause while powering on.

## Work log

- 2026-12-25 (firmware): vendored release 1.0 into `firmware/` (identical to upstream `main`), `uf2tool.py` (hex->UF2, info, compare; round trip reproduces the official UF2 byte for byte), headless `build.py` (identical to MPLAB X output), `firmware/DEVLOG.md`. Measured the noise: it appears when the X/tool carriage is the minor axis of a coupled move; higher feed rate does not help. Fixed a relative-path bug in `uf2tool hex2uf2`. Motor drive facts and toolchain notes are above.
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
