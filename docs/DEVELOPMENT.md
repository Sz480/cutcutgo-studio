# Development

Setup, everyday commands and the rules of this project. Architecture: [`ARCHITECTURE.md`](ARCHITECTURE.md); open work: [`ROADMAP.md`](ROADMAP.md).

## Rules

- **Never send Ctrl-X, `!` or `$X` to the machine** (red LED, power cycle needed). The app's terminal blocks them.
- **Interrupt changes only with a check in the disassembly**, following the rules in [`../firmware/DESIGN.md`](../firmware/DESIGN.md#rules-for-interrupt-changes) (Build 23 bricked the application).
- **Never commit** the five files MPLAB X rewrites under `firmware/treecut.X/nbproject/` on every IDE build (host paths, line endings; `git restore firmware/treecut.X/nbproject`), nor `firmware/backup/` (git-ignored).
- Small steps, each tested on the machine before the next. Machine tests: tool raised and no material for motor changes, hand near the power button.
- Personal-use fonts in `studio/frontend/resources/fonts-local/` are in git only because the repository is private: remove them (and their history if needed) before anything is made public (see `studio/frontend/resources/README.md`).
- No secrets in the repository.

## Setup (Windows)

Backend (Python 3.11; the pinned Pydantic has no wheels for newer Pythons without a C++ toolchain):

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r studio\backend\requirements.txt
```

Frontend (Node.js LTS):

```powershell
cd studio/frontend
npm ci
```

If the Electron download times out (GitHub), install with `npm ci --ignore-scripts`, download the matching Electron Windows zip by hand, verify its SHA-256 against the package's `checksums.json` and extract it into `node_modules/electron/dist`.

## Run

- `.\run.ps1` from the repository root (checks the prerequisites), or `npm run dev` in `studio/frontend`. Electron starts the backend from `.venv` on `127.0.0.1:8765`.
- Serial transcripts of every connection: `studio/logs/serial_<date>_<time>.log` (git-ignored). Read them first when something on the machine looks wrong.

## Checks

```powershell
.\.venv\Scripts\python.exe -m pytest -q studio\backend\tests      # backend
cd studio/frontend
npx tsc --noEmit -p .                                              # types
npx vitest run                                                     # frontend tests
npm run build                                                      # production build
```

## Firmware

Toolchain: XC32 **v4.45** (`C:\Program Files\Microchip\xc32\v4.45`), pack PIC32MX_DFP **1.5.259** extracted to `firmware/backup/PIC32MX_DFP-1.5.259`; MPLAB X is optional (6.20 on the notebook, do not update; 6.35 on the work PC).

```powershell
python firmware/tools/build.py --xc32 "C:/Program Files/Microchip/xc32/v4.45" --dfp firmware/backup/PIC32MX_DFP-1.5.259
python firmware/tools/uf2tool.py hex2uf2 firmware/build/treecut.X.production.hex firmware/releases/treecut-vX.Y.Z_build-id-<id>_flash-me.uf2
```

- `build.py` replays MPLAB X's compiler and linker commands for the configuration `treecut_bl` and gives a byte-identical hex. The configuration `treecut` is the standalone image for a hardware programmer: never flash it over USB.
- Disassembly check: `xc32-objdump -d` on the ELF in `firmware/build/`; see `firmware/DESIGN.md` for what to look at.
- Release steps and versioning: `firmware/DESIGN.md`; build details, flashing and rollback: `firmware/README.md`.

## Handbook

German user handbook in `docs/handbuch/`, built from `docs/handbuch/_quelle/` (see the README there):

```powershell
python docs/handbuch/_quelle/build.py
```

Commit the generated pages together with the sources.

## Logo and icon

```powershell
cd studio/frontend
node scripts/brand.mjs          # SVG logo, icon and logoPaths.ts from one shared tree-T shape
python scripts/brand_raster.py  # PNG and ICO (Edge headless + Pillow)
```

The handbook copies the logo, so rebuild it afterwards.

## Repository layout

| Path | Content |
|---|---|
| `studio/frontend/` | Electron + React + TypeScript app (`src/main`, `src/renderer`, `tests`, `resources`, `scripts`) |
| `studio/backend/` | FastAPI backend and its tests |
| `treecut/` | Python driver and path strategies (from inkscape-cutcutgo, GPLv2) |
| `firmware/` | Treecut firmware (MPLAB X project `treecut.X`, `releases/`, `tools/`) |
| `docs/` | these documents and the handbook |
| `examples/` | test patterns for the machine and legacy sample artwork (see its README) |
