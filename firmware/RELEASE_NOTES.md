# Firmware release notes

The firmware is called **Treecut** from v1.8.0 on; up to v1.7.0 it was CutcutGo (the upstream name). Older entries keep the name they had.

Versioning from 1.1.0 on: the release is a semantic version **X.Y.Z**, the build id (yymmddNN) names one build. `$I` reports both as `[FW:X.Y.Z:<build>]`; the GRBL line `[VER:1.1h.<build>:]` stays for compatibility. The app shows only X.Y.Z (v1.0 = build 26122724 is shown as 1.0.0).

`releases/` keeps only the current release, its predecessor and the CutcutGo 1.0 rollback image. The UF2 files of the older entries below are in the Git history (cleanup of 2026-12-29), the source of a release is the commit that added its UF2.

## v1.8.1 (build id `26122907`, 2026-12-29) - confirmed on the machine

File: `releases/treecut-v1.8.1_build-id-26122907_flash-me.uf2` (603 blocks, UF2 sha256 `060fd296a709e9d9...`, hex sha256 `eec2691d7a83a8af...`). Fallback: `treecut-v1.8.0_...`.

- **X travel `$130` = 345 mm** (was 330, a CutcutGo default): carriage from home to the end stop, measured by the user on the machine. Soft limits stay off, so jobs are not affected; homing still sets X to 0 (`HOMING_FORCE_SET_ORIGIN`), only its longest search grows from 495 to 517 mm (1.5 x `$130`). With the pen (38 mm left of the blade) the 11.5 inch usable width needs up to 330.1 mm, which 330 did not cover.
- App (no firmware needed): jogging stops X at 343 mm (2 mm before the end stop).
- Interrupts unchanged (Timer1 IPL 1, CN IPL 2, USB IPL 4).

## v1.8.0 (build id `26122906`, 2026-12-29) - Treecut rename, confirmed on the machine

File: `releases/treecut-v1.8.0_build-id-26122906_flash-me.uf2` (603 blocks, UF2 sha256 `16ef91d36ee99db8...`, hex sha256 `d8f03f40c6f3c8cf...`). Fallback: `v1.7.0_build-id-26122905_flash-me.uf2`.

Rename only, no change in behaviour:
- **Name:** Treecut firmware; `$I` reports `[FW:1.8.0:26122906]` (format unchanged, the app reads it as before).
- **USB names:** manufacturer "Treecut", product "Treecut (Cricut Maker 1)" (were Microchip's demo strings "Microchip Technology Inc." / "Simple CDC Device Demo"). VID 0x04D8 / PID 0x000A unchanged, so the app and the COM port stay the same.
- **Project:** MPLAB X project `firmware/treecut.X` (was `cutcutgo.X`), Harmony configuration `src/config/treecut`, build configurations `treecut` / `treecut_bl`. Renaming alone gave a byte-identical build (hex sha256 `2bd0f75d...` = v1.7.0).
- Not renamed: the bootloader (CutcutGo's, its USB drive is still called "CutcutGo"), the licence file `LICENSE-cutcutgo-MIT`, the GRBL banner and `[VER:1.1h...]` (senders rely on them).
- Interrupts unchanged, checked in the disassembly (Timer1 IPL 1, CN IPL 2, USB IPL 4).

## v1.7.0 (build id `26122905`, 2026-12-29) - cleanup release, to be tested on the machine

File: `releases/v1.7.0_build-id-26122905_flash-me.uf2` (603 blocks, UF2 sha256 `7fa0a65023756c79...`, hex sha256 `2bd0f75dbaf56f2f...`). Fallback: `v1.6.0_build-id-26122904_flash-me.uf2`. All commands: `COMMANDS.md`.

A clean state after two days of experiments: only what is used, nothing open in the firmware itself.

- **Speed back to quality:** default limits 50 mm/s, 300 mm/s^2, 45 % drive on both axes (1.6.0: 100/75, 500/400, 55 %). The app's Langsam / Normal / Schnell = 25 / 35 / 50 mm/s (`$VF` 1.0 / 1.4 / 2.0). At 50 and 75 mm/s the user saw clear steps in the curves of a heart; 50 mm/s with 300 mm/s^2 was rated 1-2 in the 1.5.0 test.
- **Kept from the last days:** encoder interrupt priority 2 above the servo tick (1.6.0, encoder losses fixed), `$VA` for the terminal, `$SN`/`$LIGHT` (50 kHz burst read), `Enc:` and `Pn:` in the status report, our servo controller.
- **Removed:** `$VM` (job drive switch; burst stays for Z, homing and the mat), the Vitro PID and `$VK`, the test move `$VS`, the job log `$VT`, `$IO`, `$I2C`, `$LOAD`, the PORTG debug number after the state name, GRBL's own `Pn:` field (only ever `P`, a probe pin that does not exist here).
- Interrupts as in 1.6.0, checked in the disassembly: Timer1 IPL 1, change notification IPL 2, USB IPL 4, software context save; `EVIC_Initialize` and `button_init` both set CN priority 2.
- **App:** service view without the speed test card, the drive switch and the pin diagnostics; the colour sensor is no longer polled while the machine moves (the firmware answered `error:8`); the app ends its backend properly on close and an older backend before start (on Windows the venv's `python.exe` is a launcher, killing it left the real backend running with old code).

## v1.6.0 (build id `26122904`, 2026-12-29) - to be tested on the machine

File: `releases/v1.6.0_build-id-26122904_flash-me.uf2` (649 blocks, UF2 sha256 `d98688d66ef64068...`, hex sha256 `c29bf266e5000...`). Fallback: `v1.5.0_build-id-26122903_flash-me.uf2`.

- **Encoder interrupt priority 2** (was 1, the same as the Timer1 servo tick): the change-notification interrupt (encoders and buttons) now pre-empts the 1 ms tick, which takes up to about 200 us, so encoder edges are no longer held back at speed (1.5.0 speed test: Y lost 46 edges in the star at 100 mm/s and 663 at 150 mm/s). The same value in all three places: `EVIC_Initialize` (`IPC8SET 0x800`), `button_init` (`CNIP = 2`) and the handler declaration (`ipl2SOFT`). Not 7: no shadow register set (Build 23). Timer1 stays 1, USB 4. Idea from vitro-servo, which runs its encoder interrupt above its control loop (MIT).
- **New default limits** = run 2 of the 1.5.0 speed test: `[VA:100.0,75.0,500,400,55.0]` (X 100 mm/s, Y 75 mm/s, 500 / 400 mm/s^2, 55 % drive).
- App: on 1.6.0+ the job speeds are Langsam / Normal / Schnell = 50 / 75 / 100 mm/s (`$VF` 2 / 3 / 4); older firmware keeps 0.8 / 1.0 / 1.2. "Standardwerte" in the speed card follows the firmware.
- Checked in the disassembly: prologues Timer1 `ori k1,k1,0x400` (IPL 1), CHANGE_NOTICE `0x800` (IPL 2), USB `0x1000` (IPL 4), all `rdpgpr` (software context save, no shadow set); `EVIC_Initialize` stores 0x800 to IPC8SET; `button_init` inserts 2 into IPC8 bits 10..12.

## v1.5.0 (build id `26122903`, 2026-12-29) - to be tested on the machine

File: `releases/v1.5.0_build-id-26122903_flash-me.uf2` (649 blocks, UF2 sha256 `3b820546f2fee864...`, hex sha256 `b11c9a258750b543...`).

- **Servo speed limits settable:** `$VA` shows, `$VA=vx,vy,ax,ay,umax` sets until power-off: top speed per axis (mm/s, X 5..250, Y 5..150), acceleration per axis (mm/s^2, 50..3000) and the drive limit of both servo controllers (%, 20..80). Defaults are exactly the 1.4.0 behaviour: `[VA:50.0,50.0,300,300,45.0]`. Reference values of vitro-servo on the author's machine: X 200 mm/s, 800 mm/s^2; Y 125 mm/s, 500 mm/s^2; 80 % drive.
- Each path segment now keeps every axis within its own top speed, and gets the path acceleration both axes allow (1.4.0: one 300 mm/s^2 and 50 mm/s for the path, whatever the direction). With the defaults nothing changes on a diagonal either (both axes 50 mm/s / 300 mm/s^2, the path is at most as fast as before).
- `$VF` accepts 0.5..8 (was ..2): the app's F10 is clamped to F1500 = 25 mm/s, so factor 8 = 200 mm/s path speed.
- Following-error stop unchanged: an axis more than 300 counts (X 3.2 mm, Y 1.3 mm) behind ends the job with `[SERVO:fault=2]`. That is the safety net for the speed tests.
- No interrupt setting changed; Timer1 and CN handlers IPL 1 in the disassembly, same three vectors.
- App: new card "Geschwindigkeit (Test)" in the service view: the five limits (amber = not default) and a test speed factor that replaces the material speed for the next jobs until "Aus".

## v1.4.0 (build id `26122902`, 2026-12-29) - to be tested on the machine

File: `releases/v1.4.0_build-id-26122902_flash-me.uf2` (643 blocks, UF2 sha256 `feca23b4d4a53ed5...`, hex sha256 `acf072ca36f97f6c...`).

- **Second servo controller for A/B tests:** `$VM=2` runs jobs with the position loop of Vitro-Media-Lab/Cricut-Maker-Servo (`core/servo.c`, MIT, Elijah Davis), ported to float: PID with filtered D, velocity, acceleration and friction feed-forward, integrator with anti-windup, deadband with hysteresis and "let go" after 300 ms at rest. `$VM=1` is our controller as before, `$VM=0` the old burst drive. Only the controller changes: path, speed (`$VF`, max 50 mm/s), acceleration (300 mm/s^2) and corners stay ours, so the comparison is fair. Switch only when idle.
- **`$VK`** shows the gains of the Vitro PID, `$VK=<16 values>` sets them until power-off: X then Y, each `kp,ki,kd,kff,kaff,kfc,imax,db` in vitro-servo's units (`$150..$230`). Defaults = the author's machine (`settings/author-maker1.txt`): X `2.2,10,6,3.61,141.7,6,20,3`, Y `1.6,10,8.2,2.95,171.6,6,20,8`.
- One deviation from the original: the acceleration fed to `Kaff` is limited to twice the profile's acceleration, because our path stops at sharp corners and turns at creep speed there; the step in the reference speed would kick the motor for one tick.
- No interrupt setting changed; Timer1 and CN handlers IPL 1 in the disassembly, same three vectors.
- App: the service card's drive switch has three positions: "Servo (eigener Regler)", "Servo (Vitro-Regler)", "Alt (Burst)".

## v1.3.0 (build id `26122901`, 2026-12-29) - confirmed on the machine (sensor, bus, encoder position, buttons, load)

File: `releases/v1.3.0_build-id-26122901_flash-me.uf2` (628 blocks, UF2 sha256 `fad98b2f8bcef1b0...`, hex sha256 `8ceb469b33c9f99d...`). First things taken over from Vitro-Media-Lab/Cricut-Maker-Servo (MIT, Elijah Davis; comparison summarised in `DESIGN.md` and `../docs/ROADMAP.md`). Report and diagnostics only: no motion code, no interrupt setting changed.

- **Colour sensor `$SN`:** the six data bytes (green, red, blue) are read in one I2C transaction from register 0x09, as Vitro's `core/i2c.c` `i2c_read_reg()` (1.2.0: twelve separate reads, values could come from two conversions); bus clock 50 kHz instead of about 100 kHz, as Vitro (long ribbon cable). Default range now `$SN=1` (10000 lux): with the light on the sensor reads above 20000 there, so 375 lux saturates. `$SN=0` still selects the fine range.
- **`$I2C`** (new, read only): the bus lines at rest and every address that answers, `[I2C:SCL=1,SDA=1,found=44]` (hex). For a `[SN:ERR=nak]`: shows whether the lines are stuck low or the sensor is at another address. After Vitro's `$I2C`.
- **Live position from the encoders:** `?` ends with `|Enc:<x>,<y>` in mm: the G-code position at the last position sync (power-on, `$H`, mat move) plus what the X and Y encoders moved since. `MPos` stays as it was (GRBL's step counter, which the drives never update).
- **Buttons in `?`:** `|Pn:` with the buttons held down at that moment (H pause, S logo, U load, O power), as Vitro. Pause and logo are read as active high: their polarity is not confirmed (also not by Vitro). Nothing new happens when they are pressed.
- **`$LOAD`** (new): `[LOAD:tick=<per mille>,peak=<per mille>]`, the share of the 1 ms Timer1 tick (servo, timers, LEDs) taken by the last tick and the highest since the previous `$LOAD`. Measured with the core timer inside the existing handler; idea from Vitro's `$D` `[LOAD:...]`.
- Checked in the disassembly: Timer1 and change-notification handlers still IPL 1 (`ori k1,k1,0x400`), the same three vectors used (Timer1, USB, CN), no IPC register touched.
- App: the service card "Maschine" shows the encoder position and pressed buttons when the firmware reports them.

## v1.2.0 (build id `26122804`, 2026-12-28) - light confirmed on the machine, `$SN` still to test

File: `releases/v1.2.0_build-id-26122804_flash-me.uf2` (620 blocks, UF2 sha256 `8eb3ab67ab175e15...`, hex sha256 `3b67e495cfc3e72f...`).

- **Carriage light** `$LIGHT=1` / `$LIGHT=0` (report: `$LIGHT` -> `[LIGHT:0|1]`): RF2 pulled low switches it on (gate of a P-MOSFET with a pull-up), released it is off. RF2 is never driven high. Off after every power-on.
- **Colour sensor** `$SN` -> `[SN:<red>,<green>,<blue>,<light>,<range>]` (16-bit counts) or `[SN:ERR=nak]` / `[SN:ERR=id:<hex>]`. ISL29125 RGB light sensor, I2C address 0x44, bit-banged open drain on RA2 (SCL) / RA3 (SDA) at about 100 kHz, polled in the main loop (no interrupts). Configured on first use: red, green and blue continuously, 16 bit. `$SN=0` full scale 375 lux (default), `$SN=1` 10000 lux. Idle only.
- Pins and sensor from Vitro-Media-Lab/Cricut-Maker-Servo (MIT, `hal/pic32mx470`), found there on a Maker 1; they match the `$IO` reading of this machine (RA2/RA3 idle high, RF2 input high). Nothing else in this firmware uses RA2, RA3 or RF2.

## v1.1.2 (build id `26122803`, 2026-12-28) - to be confirmed on the machine

File: `releases/v1.1.2_build-id-26122803_flash-me.uf2` (605 blocks, UF2 sha256 `7ae07d8f45abbe2f...`, hex sha256 `1e0dd1149fe514f3...`). Only `$IO` changed:

- Each analog input is converted twice with the longest sampling time (31 TAD); the second value is printed, so a high-impedance input no longer shows the charge left from the previous channel.
- Not sampled (-1): every input whose pin the firmware uses as digital or as output, from the full channel-to-pin map (AN20 = RE2, AN21 = RE4, AN22..23 = RE5..6, AN24..26 = RD1..3, AN27 = RE7). 1.1.1 sampled AN21 (blue power LED) and the motor outputs.

## v1.1.1 (build id `26122802`, 2026-12-28) - tested: power-off eject works, analog values read

File: `releases/v1.1.1_build-id-26122802_flash-me.uf2` (604 blocks, UF2 sha256 `21dd04eba3fdf9ed...`, hex sha256 `06e21922dc85b555...`). Fixes two faults found in the 1.1.0 test:

- **Power-off now really ejects the mat.** The shutdown waited only until the Y motor was IDLE, but the mat move runs step by step from a timer and Y is IDLE between two steps: the wait ended after the first step and `stepper_deinit()` stopped the move (same in CutcutGo 1.0). It now waits until the whole planner block is done (`st_block_active()`); the up/down state switches to the new mat state only then, too.
- **`$IO` analog values.** The ADC module is disabled at start-up (`PMD1 = 0x1101`, bit AD1MD), so every reading timed out (-2). `$IO` now enables the module for the reading and disables it again.
- After a mat move the step control returns to normal operation (as homing does); before, it stayed in system-motion mode until the next `$H`.

## v1.1.0 (build id `26122801`, 2026-12-28) - tested: button and app share the mat state; power-off eject and analog values failed, fixed in 1.1.1

File: `releases/v1.1.0_build-id-26122801_flash-me.uf2` (603 blocks, UF2 sha256 `dc4c63fd118101b3...`, hex sha256 `0aa061c33e527f75...`). Flash and rollback as for v1.0 (rollback to v1.0: `releases/v1.0_build-id-26122724_flash-me.uf2`).

### What changed against v1.0

- **One mat state for button, app and power-off.** The firmware keeps whether the mat is loaded and how far it was pulled in. The up/down button, the new `$MAT` command and the power-off sequence all use that state, so the button and the app can no longer disagree.
  - Load distance: 10 mm by default (was 50 mm on the button); `$MAT=<mm>` sets it for later loads, button included, until power-off.
  - Unload distance: the stored feed plus whatever Y was moved by G-code since (G-code Y is 0 at the loaded position), so a jogged mat still comes fully out.
  - Mat moves are now a pure relative Y move; before, the move also targeted X0 Z0 absolute.
- **Power-off ejects the mat** whenever the firmware state says loaded, also when the app loaded it (up to 1.0 only after a button load).
- **Status report:** `?` ends with `|Mat:<0|1>,<feed mm>` (the app sees button loads), and reports `Run` while the mat moves, during warm-up and shutdown (up to 1.0 the state name was empty: `<|MPos:...>`).
- **`$IO` diagnostics** (read-only) to find the carriage sensor: ANSEL/TRIS/PORT of ports A..G and one raw reading 0..1023 of each analog input AN0..AN27. Nothing is reconfigured; the ADC, unused elsewhere, is switched on for the reading and off again (polled, no interrupts). Inputs on pins the firmware uses as digital (buttons, motor pins: ANSEL cleared) are not sampled and print -1.
- `$I` also prints `[FW:1.1.0:26122801]`.
- Interrupt code unchanged.

### New commands

| Command | Meaning |
|---|---|
| `$MAT` | mat state: `[MAT:<loaded 0/1>,<feed mm>,<load distance mm>]` |
| `$MAT=<mm>` | load by mm (0 < mm <= 50, Idle only; no move if already loaded); the distance is kept for the button |
| `$MAT=0` | unload (no move if already out) |
| `$IO` | `[IO:A,ANSEL=........,TRIS=........,PORT=........]` for A..G and `[AD:v0,...,v27]` (Idle only) |

`$MAT=` answers `ok` before the move starts; wait for a `?` report with `Idle` and the new `Mat:` state.

## v1.0 (build id `26122724`, 2026-12-28)

First official release of the CutCutGo Studio firmware for the Cricut Maker (gen 1, PIC32MX470F512L, CutcutGo UF2 bootloader). Based on CutcutGo release 1.0 (GRBL 1.1h).

File: `releases/v1.0_build-id-26122724_flash-me.uf2` (UF2 sha256 `c7673b79dd262b83...`, hex sha256 `af681fc70000...`). `$I` answers `[VER:1.1h.26122724:...]`.
Flash: switch off, hold Pause and switch on, copy the file onto the `CutcutGo` drive. Rollback: `releases/0_official-1.0_ROLLBACK.uf2` the same way.

### What changed against CutcutGo 1.0

- **Servo drive for X/Y in jobs.** X/Y-only planner blocks run through a 1 kHz position servo per axis (velocity feed-forward, friction compensation, proportional term, dead zone at rest) with a continuous reference along the path: segment queue of 16, corner speed `min(v) * cos(angle)^4`, braking look-ahead, acceleration 300 mm/s^2. Replaces the 8-count bursts that made coupled moves rattle. Z (tool), homing, jogging and mat moves keep the original drive.
- **Encoder reading fixed.** All encoders are read from one PORTG sample per interrupt; the old per-motor read lost Y edges whenever X and Y moved together (0.3-0.4 mm errors on circles).
- **Speed.** Job speed = programmed feed rate x `$VF`, default **1.0** (the app sends F1500 = 25 mm/s). 0.8 = slow, 1.2 = fast. The firmware still clamps F to 1500..5000 mm/min.

### Commands (all answer with a `[...]` line and `ok`)

| Command | Meaning |
|---|---|
| `$VG` | show servo settings: `[VG:d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy,VF=..,VM=..]` |
| `$VF=f` | job speed factor 0.5..2 (default 1.0) |
| `$VM=0` / `$VM=1` | jobs with the original burst drive / with the servo (default 1) |
| `$VP=d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy` | servo gains, Idle only (default `10,1.69,0.6,0,9,1.58,0.6,0`) |
| `$VS=dx,dy,v,a` | servo test move of dx/dy encoder counts (X 94.08/mm, Y 233.12/mm) at v mm/s and a mm/s^2, Idle only; prints position traces `[XP:]` `[YP:]` (counts) and drive traces `[XU:]` `[YU:]` (0.1 %). Home afterwards. |
| `$VT=1` / `$VT=0` | start / stop and print the job log: per 50 ms of driving mean and max following error `[EXMEAN:]` `[EYMEAN:]` `[EXMAX:]` `[EYMAX:]` (counts, at most 300 windows = 15 s) |
| `$POS` | encoder vs. commanded position and cumulative invalid encoder transitions: `[POS:X rel= th= Y rel= th= Xerr= Yerr=]` |

Settings changed with `$VF`, `$VM`, `$VP` are lost at power-off.

### Known limits

- The X carriage runs smoothly only above about 32 mm/s; slower X motion (steep lines, circles) shows a slight stick-slip jitter.
- A few invalid Y encoder transitions per job remain (`Yerr` grew by 1 to 37 per job in the tests); no visible effect on the test drawings.
- Never send Ctrl-X, `!` or `$X`: the firmware ends in a red-LED state that needs a power cycle.
- Y is not tracked between jobs: every `$H` makes the current mat position Y=0.
