<p align="center"><img src="studio/frontend/resources/brand/treecut-logo.svg" alt="Treecut" width="360"></p>

# Treecut Studio

Treecut Studio is a desktop application for preparing vector or raster artwork and drawing or cutting it with a **Cricut Maker 1** that runs the **Treecut firmware** (a servo-driven rework of CutcutGo, see `firmware/`). It is an independent application; the name and the logo (a tree crown over the T) play on Cricut's word mark.

Treecut was called *CutCutGo Studio* until 2026-12-29 (repository `cutcutgo-studio`, now `treecut`). Projects of that name (`.ccgproj`) still open, and the app takes over its old settings once.

## Project layout

- `studio/frontend/` — Electron, React and TypeScript desktop interface. Logo and icon: `studio/frontend/resources/brand/` (made by `scripts/brand.mjs` and `scripts/brand_raster.py`).
- `studio/backend/` — FastAPI service for device control, image tracing and cut jobs.
- `treecut/` — Python device driver and path strategies used by the backend (from inkscape-cutcutgo, GPLv2).
- `firmware/` — Treecut firmware for the Cricut Maker 1 (based on CutcutGo, MIT), MPLAB X project `firmware/treecut.X`; build and flashing: [`firmware/README.md`](firmware/README.md), commands: [`firmware/COMMANDS.md`](firmware/COMMANDS.md).
- [`docs/manual/`](docs/manual/index.html) — the user manual in German (installation of bootloader and firmware, the app, first drawing, problems); in the app under Hilfe › Handbuch (F1). Built from `docs/manual/_source/`.
- `examples/` — a few SVGs to try: pen test, line and circle tests, and sample motifs.

## Documentation

| Document | Content |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | how app, backend, driver and firmware fit together; device protocol facts |
| [`docs/MACHINE.md`](docs/MACHINE.md) | the Cricut Maker 1: board, motors and encoders, geometry and offsets, buttons, colour sensor |
| [`firmware/DESIGN.md`](firmware/DESIGN.md) | servo and burst drive, controller, interrupts and their rules, mat, versions and releases |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) | rules, setup, checks, firmware build, user manual and logo |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | open work |
| [`firmware/COMMANDS.md`](firmware/COMMANDS.md), [`firmware/RELEASE_NOTES.md`](firmware/RELEASE_NOTES.md) | firmware commands; what changed in which release |

## Development setup

The backend dependencies are pinned and tested for Python 3.13. Create a project-local environment and install them from the repository root:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r studio\backend\requirements.txt
```

Install frontend dependencies and start the desktop app:

```powershell
cd studio/frontend
npm ci
```

After the one-time setup, start the desktop app with `npm run dev` from `studio/frontend`, or use `.\run.ps1` from the project root. Electron starts the backend using `.venv` automatically. Tests, firmware build and the project rules: [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Device

The target is the first-generation Cricut Maker (model CXPL301) with the main board **ATH-84-112-X3** (PIC32MX470F512L); other boards and models are not supported. The machine needs CutcutGo's UF2 bootloader (cutcutgo-bl v2.0), installed once through the 6-pin debug header on the underside of the main board with a Microchip SNAP or PICkit 3 ([CutcutGo setup guide](https://virtualabs.github.io/cutcutgo/setup.html); this erases Cricut's firmware for good). After that, the Treecut firmware from `firmware/releases/` is copied over USB. Read [`docs/MACHINE.md`](docs/MACHINE.md) before changing device commands; never send Ctrl-X, `!` or `$X` to the machine.

## Credits and upstream projects

- CutcutGo by Damien Cauquil (virtualabs): firmware and bootloader, MIT — <https://github.com/virtualabs/cutcutgo>
- inkscape-cutcutgo (driver, Inkscape extension), GPLv2 — <https://github.com/virtualabs/inkscape-cutcutgo>
- GRBL 1.1 (in the firmware), GPLv3
- Vitro-Media-Lab/Cricut-Maker-Servo (ideas and pins taken over in the firmware), MIT
- Fonts: Hershey / EMS single-line fonts, Montserrat (SIL OFL); see `studio/frontend/resources/README.md`

Not affiliated with or endorsed by Cricut, Inc. "Cricut" and "Cricut Maker" are trademarks of their owner.
