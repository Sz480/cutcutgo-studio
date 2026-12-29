# App plan: from prototype to a clean desktop app (2026-12-28)

Starting point: the firmware is done for now (v1.0, `firmware/RELEASE_NOTES.md`). The Studio app (Electron + React/Tailwind frontend, FastAPI backend, `cutcutgo/` driver) works but is a prototype: one SVG or traced image, one screen with a sidebar of panels, settings partly ignored (speed), a raw terminal for diagnostics. Goal (user, 2026-12-28): a clean user interface for everyday drawing/cutting, and a manual (service) mode that shows the servo drive at work.

## What exists today

| Area | State |
|---|---|
| Import | SVG (paths, shapes, arcs; curves to 0.03 mm), PNG/JPG trace (backend tracer) |
| Canvas | mat outline, drag to place, scale; one design at a time |
| Job | preview, send, cancel (stops sending, queued moves run out), pen/blade, pressure |
| Machine | connect, live status, home, jog, tool up/down, mat load/eject, motion test, raw terminal (`TeachPanel`) |
| Logs | every serial line in `studio/logs/serial_*.log` |
| Gaps | speed setting ignored (firmware clamps F; `$VF` not used); state kept in `App.tsx`; replies read line by line without parsing; 12 stale tests; no projects, layers, text, undo |

## Phase 0: foundation (before any new screen)

1. **Device protocol layer** in the backend: send a line, read until `ok`/`error:N`, return the `[...]` lines parsed (`$VG`, `$POS`, `$VS`, `$VT`, `$I`). Check the firmware build id after connect (`26122724` or newer) and refuse servo features on other firmware.
2. **Speed that works:** job setting Slow / Normal / Fast -> `$VF=0.8 / 1.0 / 1.2` before each job (and back to the user's default after).
3. **Settings persistence:** app settings file (speed default, servo gains if changed, last mat, last tool); re-send `$VF`/`$VP` after every connect (they are lost at power-off).
4. **Frontend state:** move app state out of `App.tsx` into a small store (e.g. Zustand) with typed slices: project, selection, machine, job.
5. **Tests:** fix the 12 stale tests, keep backend and frontend suites green in every step.

Status 2026-12-28 (step 0a done):
- Done: `studio/backend/grbl_protocol.py` (parses `$I`, `$VG`, `$POS`), `$I` and `$VG` read after connect, `/api/device/status` reports `firmware_build`, `servo`, `servo_settings`.
- Done: speed Slow / Normal / Fast (`CutSettings.speed_mode`), `$VF` sent before every job; old firmware: nothing sent, status bar warns. The old 0–10 `speed` slider is gone (the firmware never used it).
- Done: job settings saved in the app (localStorage) and restored at start.
- Done: stale tests fixed (tool tests now T0 pen / T1 blade); image trace fixed for vtracer 1.0 (it returned nothing since the API change).
- Open: frontend store (item 4), re-sending changed servo gains after connect (comes with Phase 2).

## Phase 1: new user interface (Design-Space-like, German)

- **Layout:** top bar (file, project name, machine status badge with connect), left tool rail (select, shapes, text, import), centre canvas with the real mat (12x12 / 12x24 inch, cm grid and rulers, zoom/pan), right panel = properties of the selection (position, size, rotation, lock ratio, operation pen/cut), bottom or right: layer list (visibility, operation, order).
- **Several objects:** import more than one file, select, move, scale, rotate, align, duplicate, delete; undo/redo; save/open a project file (JSON with the paths and settings).
- **Make it (job flow) as a guided dialog:** 1. mat preview (what goes on the mat, where), 2. material and tool (presets with pressure and speed), 3. load mat, start, progress (lines done / total, time left), pause-free cancel with a clear message that queued moves finish.
- **Look:** one component set (Tailwind plus headless components), consistent spacing and icons, dark and light theme, clear error messages instead of raw exceptions.

Status 2026-12-28 (step 1a done, layout skeleton):
- New German layout: top bar (file, preview, draw/cut, machine badge with firmware), tool rail (select, open, fit; shapes/text placeholders), mat canvas (cm rulers, 1/5 cm grid, wheel zoom at cursor, pan by dragging the empty area, drag to move, corner handle to scale), right panel tabs Design / Material / Maschine, status bar (cursor mm, design size, tool, speed, zoom).
- The canvas now draws the parsed mm paths (what goes to the machine), no longer the raw SVG; preview paths are no longer scaled twice.
- SVG parser skips hidden content (hidden Inkscape layers, display:none, visibility:hidden, clip paths, masks): OLD/stencil-free-fonts.svg drew all three pages on top of each other.
- Next in Phase 1: several objects with selection, undo/redo, projects, guided job dialog.

Status 2026-12-28 (steps 1b/1c done):
- Fixed: jobs were clipped at machine X 206 mm (driver default); now 11.5 in usable width per tool, 12x12 mat bottom no longer cut. Confirmed on the machine.
- Inch rulers and grid by default, cm optional.
- Several objects (doc/document.ts): selection, move, scale, rotate, duplicate, delete, align, object list, undo/redo; shortcuts via the application menu (Ctrl+Z/Y/A/D) and keys (Del, Esc, arrows).
- Projects (*.ccgproj, JSON with objects and job settings): File menu new/open/save/save as, unsaved marker in the top bar.
- Open: guided job dialog, warning on closing the window with unsaved changes.

## Phase 2: manual mode (service screen)

Hidden behind a switch in the settings (or a key combination); never needed for normal jobs.

- **Machine control:** home, jog pad with step sizes, tool up/down, mat load/eject, terminal (with a blocklist: never Ctrl-X, `!`, `$X`).
- **Servo settings:** read with `$VG`, edit kp/kff/d0/ki per axis and the speed factor, apply with `$VP`/`$VF`, reset to defaults, burst/servo switch (`$VM`).
- **Test move with charts:** run `$VS` (axis, distance, speed, acceleration) and plot for X and Y: reference vs actual position, following error, drive (%). The reference is computed in the app from the trapezoid profile.
- **Job analysis:** `$VT=1` before a job, `$VT=0` after: following error per 50 ms (mean and max, X and Y) as a chart; `$POS` before/after: encoder error counters (`Xerr`/`Yerr`) with a warning threshold.
- **Log viewer:** the session transcript with filter (sent, received, `[...]` lines).

**Status 2a (2026-12-28):** done except the log viewer filter. Backend `/api/service/*` (servo, defaults, mode, test-move, counters, joblog), terminal blocklist in the backend. Frontend: Design | Service switch in the top bar (also Extras menu, Ctrl+Shift+T), `ServiceView` with machine card, encoder counters, terminal, servo table, test move with three charts per run (position Soll/Ist, following error, drive) and job analysis (mean/max per 50 ms). The old floating teach panel is gone. Checked with a mocked machine in a screenshot.

**Update (2026-12-28, user wish):** test move, job analysis and encoder counters removed from the service view (the backend endpoints stay); the terminal sits under the servo settings instead. Y direction on the jog pad swapped (▲ = +Y).

**Status 2b (2026-12-29, firmware 1.7.0 cleanup):** the service view has the machine card (with live encoder position and pressed buttons), the colour sensor card (not polled while moving), the terminal and the servo table. Removed with their backend endpoints: test move, job analysis, encoder counters, speed test card, drive switch, pin diagnostics. Open: log viewer filter.

**Status 2c (2026-12-29): colour scheme and menu.** Dark / light / follow the system (`src/renderer/theme.ts`, only in the menu Ansicht > Farbschema, remembered; the top bar has no button, removed on request). The neutral/gray Tailwind scale is a set of CSS variables; the class `light` on `<html>` mirrors it, so no component had to be rewritten (`text-white` on page colours became `text-neutral-50/100`, white stays on coloured buttons; canvas rulers use `fill-/stroke-neutral-*`, the mat stays light in both schemes). The Electron menu is German: Datei, Bearbeiten, Ansicht (Farbschema, Vergrößern, Verkleinern, Originalgröße, Vollbild, in development also Entwicklerwerkzeuge), Extras (Service-Bereich). The default English Window menu (minimise, close) was dropped, the title bar does that. Not yet checked by eye in light mode: contrast of coloured badges and the canvas.

**Status 2d (2026-12-29): bundled outline fonts.** The font list of the text tool now also contains the fonts that come with the app (`studio/frontend/resources/`, see its README): Montserrat in 18 static styles (OFL, licence text next to the files) and Autography and Afrah Regular (`resources/fonts-local/`: personal-use licence / no licence file, in git only because the repository is private; remove before anything is made public). Variable fonts are skipped (the parser draws only the default weight). Autography is a connected script: its overlapping outlines are cut as they are until the weld function of phase 3 exists.

**Status 2e (2026-12-29): rebranding to Treecut Studio.** Word mark in the top bar, app icon, Help > Über Treecut Studio (versions, credits), `.tcproj` files (`.ccgproj` still open), settings keys `treecut.*` with a one-time copy of the old ones (`storageMigration.ts`).

**Status 2f (2026-12-29): handbook.** `docs/handbuch/` (German, plain HTML in the Treecut look, light/dark, works as GitHub Pages site): Willkommen, Voraussetzungen (board table with photos), Bootloader, Firmware, Treecut Studio, Erste Zeichnung, Hilfe bei Problemen. Installation chapters and images after the CutcutGo documentation (MIT). Opens with Hilfe › Handbuch (F1, own window, web links go to the browser). Hilfe has two about dialogs: Über Treecut Studio (app version, licence, driver and fonts) and Über Treecut Firmware (version and build of the connected machine, required board, bootloader, CutcutGo/GRBL/vitro credits), both with links into the handbook. Built by `docs/handbuch/_quelle/build.py`.

## Phase 3: design features

- Text for pens with single-line fonts (Hershey); outline fonts for cutting.
- Basic shapes (rectangle, circle, polygon, star, line).
- Image trace improvements (preview, threshold, smoothing), offset/contour.
- Path order optimisation (less travel), duplicate-line removal; drag-knife compensation for cutting.

**Status 3a (2026-12-28): shapes and text done.**
- Objects can carry a `source` (shape or text parameters); the paths are made again when it changes, and project files store it (old files still open). Imported files have no source.
- Shapes (`design/shapes.ts`): rectangle with corner radius, circle/ellipse, polygon, star, heart, line. Panel fields show the real size on the mat (spec × scale).
- Text (`design/text.ts`, `design/fonts.ts`): size = height of the capitals in mm, letter spacing, line spacing, alignment, several lines.
  - Single-line fonts for the pen: 18 Hershey/EMS SVG fonts bundled in `assets/fonts/single-line` (licences in the README there), each loaded on first use.
  - Outline fonts for the blade: the installed Windows fonts (registry list, `.ttf`/`.otf`; `.ttc` collections not supported), read by the main process (`src/main/fonts.ts`, only files from that list) and parsed with opentype.js (loaded on first use).
  - New text: pen → Hershey Sans 1, blade → Arial. A hint warns when a single-line font is used with the blade.
- Still open in phase 3: weld/union of overlapping outline letters, text on a path, image trace improvements, path order optimisation, drag-knife compensation.

## Firmware 1.1.0 (2026-12-28, to be confirmed on the machine)

- Version naming X.Y.Z plus build id; the app shows only X.Y.Z (`[FW:]` line in `$I`, build 26122724 = 1.0.0).
- One mat state in the firmware for the up/down button, the app (`$MAT`) and power-off (always ejects when loaded); the app reads it from every `?` report, so button loads show up in the mat panel.
- `$IO` (pin diagnostics). 1.2.0: carriage colour sensor ISL29125 (`$SN`, I2C on RA2/RA3) and its light (`$LIGHT`, RF2), service card "Farbsensor". Next: a real use, e.g. mat edge detection on load or print-then-cut registration marks.
- Open: logo/C button could start a prepared job (with confirmation in the app); pause button stays unused (`!` is forbidden).

## Firmware wishes that may come up (later, only if needed)

- Longer job log (`$VT` window or buffer size), live position during jobs, a real cancel (the current one lets queued moves finish), Y tracking between jobs.

## Suggested order

Phase 0 (about one session) -> Phase 1 layout skeleton with the existing functions moved into it -> Phase 2 manual mode -> rest of Phase 1 (projects, layers, undo) -> Phase 3. Each step ends with a test on the machine.
