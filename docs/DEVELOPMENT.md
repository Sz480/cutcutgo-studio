# Development

Setup, everyday commands and the rules of this project. Architecture: [`ARCHITECTURE.md`](ARCHITECTURE.md); open work: [`ROADMAP.md`](ROADMAP.md).

## Rules

- **Never send Ctrl-X, `!` or `$X` to the machine** (red LED, power cycle needed). The app's terminal blocks them.
- **Interrupt changes only with a check in the disassembly**, following the rules in [`../firmware/DESIGN.md`](../firmware/DESIGN.md#rules-for-interrupt-changes) (Build 23 bricked the application).
- **Never commit** the five files MPLAB X rewrites under `firmware/treecut.X/nbproject/` on every IDE build (host paths, line endings; `git restore firmware/treecut.X/nbproject`), nor `firmware/backup/` (git-ignored).
- Small steps, each tested on the machine before the next. Machine tests: tool raised and no material for motor changes, hand near the power button.
- No secrets in the repository.

## Setup (Windows)

Backend (Python 3.13; the versions in `requirements.txt` are tested with it):

```powershell
py -3.13 -m venv .venv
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

## Distribution (portable app)

The packaged app needs neither Python nor Node on the target machine: the backend is frozen with PyInstaller and copied into the app with the user manual (`studio/frontend/electron-builder.yml`). Output in `studio/frontend/dist/` (git-ignored).

| Package | Built on | File |
|---|---|---|
| Windows 11, portable (x64) | this PC | `Treecut-Studio-<version>-win-x64-portable.exe` (one file, no installation) |
| macOS (Apple Silicon) | a Mac or GitHub Actions | `Treecut-Studio-<version>-mac-arm64.dmg` |

Windows, from `studio/frontend`:

```powershell
..\..\.venv\Scripts\python.exe -m pip install pyinstaller==6.22.3   # once
..\..\.venv\Scripts\python.exe scripts\build_backend.py              # frozen backend -> build/backend
npm run dist:win
```

macOS: on a Mac the same with `python3.13 scripts/build_backend.py` and `npm run dist:mac`, or on GitHub: Actions › dist › Run workflow (`.github/workflows/dist.yml`, started by hand only; the DMG is attached to the run as an artifact). PyInstaller cannot build for another system, so each package is built on its own platform.

Notes:
- The app version is `version` in `studio/frontend/package.json`.
- The packaged app writes its serial logs to the user's app data (`%APPDATA%\Treecut Studio\logs`, `~/Library/Application Support/Treecut Studio/logs`), set through `TREECUT_LOG_DIR`.
- Windows: electron-builder's helper archive `winCodeSign` contains macOS symlinks that Windows cannot create without admin rights. If the build stops there, extract it once without the `darwin` folder into `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0` (`7za x <archive>.7z -o<that folder> -x!darwin`).
- macOS: the app has only an ad-hoc signature (no Apple developer certificate). macOS blocks the first start; allow it once in System Settings › Privacy & Security › "Open Anyway" (or `xattr -cr "/Applications/Treecut Studio.app"`).

## Firmware

Toolchain: XC32 **v4.45** (`C:\Program Files\Microchip\xc32\v4.45`), pack PIC32MX_DFP **1.5.259** extracted to `firmware/backup/PIC32MX_DFP-1.5.259`; MPLAB X is optional (6.20 on the notebook, do not update; 6.35 on the work PC).

```powershell
python firmware/tools/build.py --xc32 "C:/Program Files/Microchip/xc32/v4.45" --dfp firmware/backup/PIC32MX_DFP-1.5.259
python firmware/tools/uf2tool.py hex2uf2 firmware/build/treecut.X.production.hex firmware/releases/treecut-vX.Y.Z_build-id-<id>_flash-me.uf2
```

- `build.py` replays MPLAB X's compiler and linker commands for the configuration `treecut_bl` and gives a byte-identical hex. The configuration `treecut` is the standalone image for a hardware programmer: never flash it over USB.
- Disassembly check: `xc32-objdump -d` on the ELF in `firmware/build/`; see `firmware/DESIGN.md` for what to look at.
- Release steps and versioning: `firmware/DESIGN.md`; build details, flashing and rollback: `firmware/README.md`.

## User manual

German user manual in `docs/manual/`, built from `docs/manual/_source/` (see the README there):

```powershell
python docs/manual/_source/build.py
```

Commit the generated pages together with the sources.

## Logo and icon

```powershell
cd studio/frontend
node scripts/brand.mjs          # SVG logo, icon and logoPaths.ts from one shared tree-T shape
python scripts/brand_raster.py  # PNG and ICO (Edge headless + Pillow)
```

The manual copies the logo, so rebuild it afterwards.

## Repository layout

| Path | Content |
|---|---|
| `studio/frontend/` | Electron + React + TypeScript app (`src/main`, `src/renderer`, `tests`, `resources`, `scripts`) |
| `studio/backend/` | FastAPI backend and its tests |
| `treecut/` | Python driver and path strategies (from inkscape-cutcutgo, GPLv2) |
| `firmware/` | Treecut firmware (MPLAB X project `treecut.X`, `releases/`, `tools/`) |
| `docs/` | these documents and the user manual (`docs/manual`) |
| `examples/` | a few SVGs to try (pen test, line/circle tests, sample motifs) |
