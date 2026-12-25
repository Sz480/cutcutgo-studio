# CutCutGo Studio

CutCutGo Studio is a desktop application for preparing vector or raster artwork and sending paths to a Cricut Maker running CutCutGo firmware. It is an independent application built around the existing CutCutGo Python driver and path-processing code.

## Project layout

- `studio/frontend/` — Electron, React and TypeScript desktop interface.
- `studio/backend/` — FastAPI service for device control, image tracing and cut jobs.
- `cutcutgo/` — Python device driver and path strategies used by the backend.
- `Inkscape-Extension/` — the related Inkscape extension, retained as a reference implementation.
- `references/` — local snapshots of upstream projects. These are intentionally excluded from Git; see [`references/README.md`](references/README.md).
- [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) — architecture notes, known integration risks and handover context.

## Development setup

Install Python dependencies from the repository root:

```powershell
python -m pip install -r studio/backend/requirements.txt
```

Install frontend dependencies and start the desktop app:

```powershell
cd studio/frontend
npm ci
npm run dev
```

Electron starts the local Python backend. Make sure `python` is available on `PATH` and points to the environment where the backend requirements were installed.

After setup, you can also start the app with `.\run.ps1` from the project root.

## Device

The current target is the first-generation Cricut Maker with CutCutGo firmware. The project README previously recorded firmware version 1.0, build `972f570`; the local firmware source snapshot is the upstream `main` archive and may differ from that release. Check [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) before changing device commands.

## Upstream projects

- Firmware: <https://github.com/virtualabs/cutcutgo>
- Inkscape extension: <https://github.com/virtualabs/inkscape-cutcutgo>
