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
- Status: built, UF2 comparison with the official image and first flash still to do.
- Expected: behaviour identical to the reference (m5 still 5).
