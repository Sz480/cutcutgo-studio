# Firmware development log

One entry per firmware build that is flashed (or built for a decision). Newest last.
Record what changed, how it was built, what was tested and the result, so that any
state can be reproduced or rolled back. General findings live in
`docs/PROJECT_CONTEXT.md`; build and flash steps in `README.md`.

## Measurement protocol (tool up, no material, mat out)

Raw terminal after Home, noise rated 1 (quiet) .. 5 (rattling):

| Id | Command | Meaning |
|---|---|---|
| m1 | `G01X100F5000` | X alone, fast |
| m2 | `G01Y30F1500` | Y alone |
| m3 | `G01X100Y5F1500` | X dominant, Y minor |
| m4 | `G01X100Y30F1500` | both comparable |
| m5 | `G01X5Y30F1500` | Y dominant, X minor (the problem case) |

Also note: LED state after boot, whether Home, jog, tool up/down and a pen rectangle still work.

## Reference: official release 1.0 (on the device)

- Image: `Cutcutgo_maker1_bootloader_app.uf2` (537 blocks, 137 472 bytes, `Grbl 1.1h`), kept in `firmware/backup/` as rollback.
- Source: identical to `firmware/cutcutgo.X` as imported.
- Results (user, 2026-12-25): m1 = 1, m2 = 1, m3 = 1, m4 = 4, m5 = 5. (Earlier: `G01X100F1500` = 1; coupled `G01X100Y30` at F1500 / F2500 / F5000 = 4 / 4 / 5.)

## Build 1: unmodified source (2026-12-25)

- Built on the private notebook: MPLAB X 6.20, XC32 4.45 (project asks 4.20, official CI used 4.35), DFP PIC32MX_DFP 1.5.259, configuration `cutcutgo_bl` (`-DBOOTLOADER_MODE`, linker script `p32MX470F512H.bl.ld`, `-Werror -Wall`).
- Result: `BUILD SUCCESSFUL` (15 s), no errors with the newer compiler.
- Status (notebook): built, UF2 comparison with the official image and first flash still to do.
- Expected: behaviour identical to the reference (m5 still 5).

## Build 1b: headless builder validated, second environment (2026-12-25)

- Second machine (work PC): MPLAB X 6.35, XC32 4.45, DFP 1.7.380 (MPLAB X 6.35 bundles 1.7.380 only; the project asks for 1.5.259). MPLAB X build there: `BUILD SUCCESSFUL` (32 s), extra assembler warnings in the newer pack's `crt0.S` (dspr2/mcu extension), no errors. Hex sha256 `4d059796f4bfabc3ca359926287bf8ea14aae34a5ed6a2ecee0f6666cc9121f6`.
- `firmware/tools/build.py` (replays MPLAB X's command lines) produced the **identical** hex with the same compiler and pack, so it is a faithful replacement for the IDE build.
- Same source, XC32 4.45, **DFP 1.5.259** (downloaded from packs.download.microchip.com, atpack sha256 `1ddc00c2...1c9`): hex sha256 `beb7d6a14e8f47350ea165dffbfcaeedf3680e7d11197727270e4442ec593478`, UF2 136 704 bytes. This is the expected result of the notebook build too: **to be compared with `Get-FileHash` on the notebook**.
- Versus the official UF2 (137 472 bytes): 768 bytes smaller and many small differences, the same size with either pack, so most likely the compiler (4.45 here, 4.35 in the official CI image). A byte-exact reproduction would need XC32 4.35 (optional, only for provenance).
- Status: not flashed yet.

## Build 1c: notebook hash confirmed, UF2 checked (2026-12-27)

- Notebook build (MPLAB X 6.20, XC32 4.45, DFP 1.5.259, `cutcutgo_bl`): hex sha256 starts with `BEB7D6A14E8F47350EA165DFFBF` and ends with `4442EC593478`, i.e. identical to the work PC headless build `beb7d6a14e8f47350ea165dffbfcaeedf3680e7d11197727270e4442ec593478` (checked by the user on both ends). The build is reproducible across both machines.
- `uf2tool.py hex2uf2` on that hex: 534 blocks, 136 704 bytes at 0x1d010000..0x1d031600, family 0x4d414b52, byte-identical to `build/dfp1.5.259/build.uf2` from `build.py`.
- Versus the official UF2 (537 blocks, 137 472 bytes): same start address and family, 768 bytes shorter, many small differences (compiler 4.45 vs 4.35). Expected, see Build 1b.
- Status: not flashed yet; next is the flash of the unmodified build and m1..m5.
