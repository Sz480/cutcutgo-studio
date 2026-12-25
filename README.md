# CutCutGo Studio

CutCutGo Studio is a desktop application for preparing vector or raster artwork and sending paths to a Cricut Maker running CutCutGo firmware. It is an independent application built around the existing CutCutGo Python driver and path-processing code.

## Project layout

- `studio/frontend/` — Electron, React and TypeScript desktop interface.
- `studio/backend/` — FastAPI service for device control, image tracing and cut jobs.
- `cutcutgo/` — Python device driver and path strategies used by the backend.
- `firmware/` — CutCutGo firmware for the Cricut Maker (vendored from upstream, MIT), build and flashing notes: see [`firmware/README.md`](firmware/README.md).
- `Inkscape-Extension/` — the related Inkscape extension, retained as a reference implementation.
- `references/` — local snapshots of upstream projects. These are intentionally excluded from Git; see [`references/README.md`](references/README.md).
- [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) — architecture notes, known integration risks and handover context.

## Development setup

The backend dependencies are pinned for Python 3.11. Create a project-local environment and install them from the repository root:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r studio\backend\requirements.txt
```

Install frontend dependencies and start the desktop app:

```powershell
cd studio/frontend
npm ci
```

After the one-time setup, start the desktop app with `npm run dev` from `studio/frontend`, or use `.\run.ps1` from the project root. Electron starts the backend using `.venv` automatically.


## Device

The current target is the first-generation Cricut Maker with CutCutGo firmware. The project README previously recorded firmware version 1.0, build `972f570`; the local firmware source snapshot is the upstream `main` archive and may differ from that release. Check [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) before changing device commands.

## Upstream projects

- Firmware: <https://github.com/virtualabs/cutcutgo>
- Inkscape extension: <https://github.com/virtualabs/inkscape-cutcutgo>
