# Firmware commands (Treecut 1.8.1)

Everything the Treecut firmware understands over USB since the 1.7.0 cleanup (1.8.0 only renamed it), and what each part is for. The machine shows up on USB as "Treecut (Cricut Maker 1)" (VID 0x04D8, PID 0x000A, as CutcutGo). How it works: `DESIGN.md`; history: `RELEASE_NOTES.md`.

**Never send** Ctrl-X (0x18), `!` or `$X` to this firmware: Ctrl-X and `!` leave GRBL in a state only a power cycle clears (red LED). The app's terminal blocks them.

## Status report `?`

`<Idle|MPos:0.000,0.000,0.000|...|Mat:1,10.0|Enc:12.345,-3.210|Pn:S>` (`...` = standard GRBL fields)

| Field | Meaning |
|---|---|
| state | `Idle`, `Run` (also mat moves, warm-up, shutdown), `Home`, `Alarm`, ... |
| `MPos` | GRBL's own position. Not updated by the drives: use `Enc`. |
| `Mat:<0/1>,<mm>` | mat loaded, and how far it was pulled in (button, `$MAT` and power-off share this state) |
| `Enc:<x>,<y>` | live position from the encoders, mm (G-code position at the last sync: power-on, `$H`, mat move) |
| `Pn:<HSUO>` | buttons held down now: H pause, S logo (C), U mat, O power. Missing when none is pressed. |

GRBL's own `Pn:` (probe and limit pins of the AVR original) is switched off since 1.7.0.

## Commands

| Command | Reply | For |
|---|---|---|
| `$I` | `[VER:1.1h.<build>:]`, `[FW:1.8.0:<build>]` | version; the app shows X.Y.Z |
| `$H` | `ok` | home Z and X; the current Y becomes Y=0 |
| `$MAT`, `$MAT=<mm>`, `$MAT=0` | `[MAT:<loaded>,<feed>,<load mm>]` | mat state; load by mm (also the button's distance until power-off); unload |
| `$SLP` | | lift tools and switch off (as the power button) |
| `$LIGHT`, `$LIGHT=1`, `$LIGHT=0` | `[LIGHT:0/1]` | light under the carriage |
| `$SN`, `$SN=0`, `$SN=1` | `[SN:<r>,<g>,<b>,<light>,<range>]` or `[SN:ERR=nak]` | colour sensor (ISL29125), range 0 = 375 lux, 1 = 10000 lux (default). Only when idle (`error:8` otherwise). |
| `$VG` | `[VG:d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy,VF=<f>]` | servo controller settings and the job speed factor |
| `$VP=<8 values>` | `[VP:...]` | set the servo gains (d0, kff, kp, ki for X, then Y) until power-off |
| `$VF=<f>` | `[VF:<f>]` | job speed factor 0.5..8: path speed = 25 mm/s x f. The app sets 1.0 / 1.4 / 1.6 (Langsam / Normal / Schnell = 25 / 35 / 40 mm/s) before every job. |
| `$VA`, `$VA=vx,vy,ax,ay,umax` | `[VA:50.0,50.0,300,300,45.0]` | servo limits: top speed X/Y (mm/s), acceleration X/Y (mm/s^2), drive limit (%), until power-off. Terminal only. |
| `$POS` | `[POS:X rel=.. th=.. Y rel=.. th=.. Xerr=.. Yerr=..]` | encoder counters; `Xerr`/`Yerr` = invalid encoder transitions since power-on |
| `$$`, `$#`, `$G`, `$N`, `$RST=...`, `$J=...`, `$C` | | standard GRBL 1.1 |

## Removed in 1.7.0

| Command | Was for | Why it went |
|---|---|---|
| `$VM` | job drive: burst / servo / Vitro PID | servo with our controller is the only job drive (burst stays inside for Z, homing and the mat) |
| `$VK` | gains of the Vitro PID | A/B test lost: louder, 14x more Y encoder errors |
| `$VS` | servo test move with trace | tuning done; the app view was already gone |
| `$VT` | following-error log of a job | as `$VS` |
| `$IO` | pin and analog dump | the carriage sensor was found (I2C on RA2/RA3) |
| `$I2C` | sensor bus scan | the sensor answers at 0x44 |
| `$LOAD` | servo tick load | measured: at most about 20 % of 1 ms |
| PORTG number after the state (`<Idle53199\|...`) | a debug leftover of CutcutGo 1.0 | |

## Buttons

| Button | Does |
|---|---|
| Power | long press: tools up, mat out if loaded, off |
| Mat (up/down) | load / unload, shares the state with `$MAT` |
| Pause, Logo (C) | nothing yet; reported in `Pn:` (H, S) |
