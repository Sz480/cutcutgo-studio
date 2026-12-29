# Treecut firmware (Cricut Maker 1)

This folder holds the Treecut firmware of the Cricut Maker 1: CutcutGo (virtualabs, MIT) vendored and reworked (servo drive, mat logic, colour sensor, ...), so that firmware and Studio can change together. It was called CutcutGo here up to v1.7.0; v1.8.0 renamed it (project folder, configurations, version name, USB name). What changed in which release: `RELEASE_NOTES.md`; all commands: `COMMANDS.md`.

| | |
| --- | --- |
| Upstream | <https://github.com/virtualabs/cutcutgo> (MIT, see `LICENSE-cutcutgo-MIT`) |
| Imported from | release **1.0** (`cutcutgo-1.0.tar.gz`); its `cutcutgo.X` was byte-identical to upstream `main` as of 2026-12. Renamed to `treecut.X` in v1.8.0 (the build stayed byte-identical). |
| Left out | `nbproject/private/` (contains the original developer's programmer serial number and home paths; MPLAB X recreates it) |
| Device | PIC32MX470F512L, GRBL 1.1h based |

```
firmware/
  treecut.X/         MPLAB X project (sources in src/, GRBL in src/grbl, motor driver in src/hal)
  releases/          UF2 files to flash (rollback, last two releases)
  tools/build.py     headless build
  tools/uf2tool.py   hex -> UF2, UF2 info, UF2 compare (stdlib only) + vendored uf2conv.py
  backup/            NOT in git: official release downloads, your rollback images
```

## Build without the IDE (recommended)

`tools/build.py` replays the exact compiler and linker commands MPLAB X issues for `treecut_bl`, but does not touch the working tree (MPLAB X rewrites five tracked files under `nbproject/` on every build: do not commit those). It needs XC32 and the pack folder; with the same compiler and pack the hex is **byte-identical** to the IDE's (verified: sha256 `4d059796...` with XC32 4.45 and PIC32MX_DFP 1.7.380).

```
python firmware/tools/build.py --xc32 "C:/Program Files/Microchip/xc32/v4.45" --dfp "<...>/PIC32MX_DFP/1.5.259"
python firmware/tools/uf2tool.py hex2uf2 firmware/build/treecut.X.production.hex firmware/build/build.uf2
```

The pack the project asks for (1.5.259) can be fetched from <https://packs.download.microchip.com/Microchip.PIC32MX_DFP.1.5.259.atpack> (a zip; extract it into its own folder, e.g. `firmware/backup/PIC32MX_DFP-1.5.259`). Reference result with XC32 4.45 + DFP 1.5.259: sha256 `beb7d6a14e8f47350ea165dffbfcaeedf3680e7d11197727270e4442ec593478`.

## Build in MPLAB X (alternative)

Needs MPLAB X IDE and the XC32 compiler. The project asks for **XC32 v4.20** and the pack **PIC32MX_DFP 1.5.259** (MPLAB X offers to download the pack). The official CI image used XC32 4.35, so a build with 4.35 is the one most likely to match the official UF2 byte for byte; any other compiler is fine for working on the firmware but will not match.

1. Pull this repository, open `firmware/treecut.X` in MPLAB X (up to v1.7.0: `firmware/cutcutgo.X`; after pulling the rename, open the new folder and close the old project).
2. Select the configuration **`treecut_bl`** (project properties -> Manage Configurations). This is the *bootloader application*, linked at `0x1d010000`. Do **not** use `treecut` for flashing over USB: it is the standalone image for a hardware programmer and would overwrite the bootloader.
3. *Clean and Build*. The result is `treecut.X/dist/treecut_bl/production/treecut.X.production.hex`.
4. Convert it to a UF2 (any Python 3):

   ```
   python firmware/tools/uf2tool.py hex2uf2 firmware/treecut.X/dist/treecut_bl/production/treecut.X.production.hex firmware/build.uf2
   ```

   The tool refuses an image that does not start at `0x1d010000`.

## First build: prove the toolchain on the unmodified source

Before changing anything, build the untouched sources and compare:

```
python firmware/tools/uf2tool.py compare firmware/build.uf2 firmware/backup/Cutcutgo_maker1_bootloader_app.uf2
```

- `IDENTICAL payload`: your toolchain reproduces the official firmware exactly.
- `DIFFERENT`: expected with another compiler version. Then flash your build once and check that the machine behaves like the official one (it should still rattle on steep moves, see `docs/PROJECT_CONTEXT.md`). Report the numbers of differing bytes so the cause can be judged.

## Flash and roll back

The bootloader is already on the machine; no programmer is needed.

1. Power the machine off. Hold **Power + Pause** while powering on (long press). The power button lights red and the lower button white, and a USB drive named **CutcutGo** appears (the bootloader is CutcutGo's and keeps its name).
2. Copy the `.uf2` onto that drive. The LEDs blink and the machine restarts; Windows may complain about the drive disappearing, that is normal.
3. Power on normally (long press Power): the power LED turns white.

**Rollback:** repeat with `firmware/backup/Cutcutgo_maker1_bootloader_app.uf2` (the official release). Keep that file safe; it is the only way back to a known-good state. Never copy the standalone `.hex`; it is not a UF2.

## Safety notes for changes

- Motor control changes can drive the carriage into its end stops. Test with the tool raised and no material, keep a hand near the power button, start with short moves.
- Hard-stopping GRBL with Ctrl-X, `!` or `$X` during a job leaves this firmware in a red-LED error state that needs a power cycle (found 2026-12-25). Do not rely on them.
- The bootloader itself is not part of this build. Do not try to reprogram it without a hardware programmer.
