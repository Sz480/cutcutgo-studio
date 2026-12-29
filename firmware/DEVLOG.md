# Firmware development log

One entry per firmware build that is flashed (or built for a decision). Newest last.
Record what changed, how it was built, what was tested and the result, so that any
state can be reproduced or rolled back. General findings live in
`docs/PROJECT_CONTEXT.md`; build and flash steps in `README.md`.

## Measurement protocol (tool up, no material, mat out)

Raw terminal after Home, noise rated 1 (quiet) .. 5 (rattling). The commands are absolute (G90): **before each of m3..m5 go back to X0 Y0 with single-axis moves** (`G01X0F5000`, then `G01Y0F1500`), otherwise the axis is already at its target and the move is not coupled (all 1, found 2026-12-27):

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

## Build 1d: unmodified build flashed (2026-12-27)

- Flashed `firmware/releases/1_unmodified-build_flash-me.uf2` (XC32 4.45, DFP 1.5.259, UF2 sha256 `f948463e86ffc99e...`) on the private notebook by drag and drop onto the CutcutGo drive. Windows reported an interrupted action when the drive disappeared (normal); power LED purple/arrows blinking while flashing, then white.
- Checks (app on the work PC): app connects, pen test draws, Home, jog, tool up/down and mat load/eject work.
- Noise (start at X0 Y0 each time): m1 = 1, m2 = 1, m3 = 3, m4 = 5, m5 = 5. Official 1.0 reference: 1, 1, 1, 4, 5. The first run with no return to X0 Y0 gave all 1 (no coupled move happened).
- Assessment: m5 (the problem case) still rattles like the original, so the build behaves like the original. m3/m4 are 1-2 points louder, within the spread of a listening test (start conditions of the reference run not recorded), not repeated. Source is identical, only the compiler differs (4.45 vs 4.35).
- Status: step 2 of the handover done. Next: step 3a (build id in the `$I` line).

## Build 2: build id in the version line (2026-12-27, built, not flashed yet)

- Change: `GRBL_VERSION_BUILD` in `src/grbl/grbl/grbl.h` from `20190830` to `26122701` (format yymmddNN, **same length on purpose** so nothing else shifts). `$I` now answers `[VER:1.1h.26122701:...`. Next builds: bump NN / date.
- Built headless (XC32 4.45, DFP 1.5.259): hex sha256 `8c2d0bcca12597ffdc604279d2e2f562956fa75b3047dc47ec01adb3c21833f7`. File: `firmware/releases/2_build-id-26122701_flash-me.uf2` (UF2 sha256 `e1a1aaef013e3263...`).
- Versus Build 1 (unmodified): 6 differing bytes in 2 ranges, only the version string. Behaviour must be identical (m1..m5).
- Studio: the raw terminal (Teach panel) now logs the device's reply lines (`<  ...`) up to ok/error, so `$I` shows the version there. Test `test_send_raw_logs_device_replies`.
- To check after flashing: `$I` shows `26122701`; app, Home, jog, tool still work. Then m1..m5 only if you want to see that nothing changed.

## Build 2 confirmed, Build 3: experiment A, X drive value 2200 (2026-12-27, built, not flashed yet)

- Build 2: flashed, `$I` shows `26122701` (user).
- **Correction of the earlier motor note:** the PWM polarity is inverted. `OCM = 0b110` sets the pin high until `TMR2 == OCxRS` (high time = RS / PR2, PR2 = 2400); in `hal_motor_set_direction()` the forward case is `in1 = Vcc, in2 = PWM` (slow decay), so the bridge **drives while the PWM pin is low** and brakes while it is high. Effective drive = `1 - RS/2400`: X 2000 = **17 %**, Y 1500 = **37.5 %**; `HAL_MOTOR_SPEED_MAX 800` (67 %, strongest) and `_MIN 2300` (4 %, weakest) fit this. So **a larger value means a weaker drive**. (Inferred from the code, not measured; the experiment also tests this.)
- Burst size: the 8 counts are not one constant; `hal_motor_step()` uses `8 + offset` (catch-up of up to 8 counts) and `rel_pos_th += 8 * direction`, and the stepper loop assumes 8 counts per GRBL step. Changing the burst size is therefore a coordinated change in `motor.c` and `stepper.c`, not a cheap one-liner: moved behind the simple value experiments.
- Experiment A: `HAL_MOTOR_SPEED_X` 2000 -> **2200** (effective drive 17 % -> 8 %: gentler kick and brake of the X carriage). Build id `26122702`. File `firmware/releases/3_x2200_build-id-26122702_flash-me.uf2`, hex sha256 `222475c936a4ab5e...`, 3 differing bytes versus Build 2.
- Risk: X may not start or stall; `hal_motor_stall_detection()` then reports a hard limit (alarm / red LED style error, needs a power cycle, no damage expected). If X does not move properly: flash `2_...` again.
- To test (start X0 Y0 each time, tool up, no material): `$I` shows 26122702; m1 (X alone), then m5 and m4, m3; also note whether X alone still moves at the right pace and a pen rectangle looks right (distortion of lines, missing steps: compare the X length of a drawn 50 mm line).

## Build 3 result and correction, Build 4: X run speed 2000 (2026-12-27)

- Build 3 (`HAL_MOTOR_SPEED_X` 2200, id 26122702) flashed, `$I` ok. Noise (start X0 Y0): m1 = 1, m2 = 1, m3 = 5 (low-frequency rattle), m4 = 3 (slight), m5 = 3. Build 1 had 1, 1, 3, 5, 5.
- **Finding: Build 3 was a null experiment for jobs.** `main.c` starts every power-on with `EXEC_WARMUP`; `protocol.c` (warm-up branch `wu_dir == 0`, the normal one) finds the minimum moving X value (starts at 2300, 10 ms per -10, stops after 500 counts), then homes Z and X and finally sets **X to a fixed 1800** (`hal_motor_set_speed(&HAL_MOTOR_X, 1800)`, effective drive 25 %). `HAL_MOTOR_SPEED_X` (2000/2200) only applies until the warm-up has finished, so changing it does not change the job drive. (The fallback branch `wu_dir == 1` keeps `wu_speed - 200` instead.)
- Consequence: Builds 1, 2 and 3 drive jobs identically, so the swings 3/5/5 -> 5/3/3 are the **spread of the listening ratings (about +-2)**. Single ratings cannot resolve small effects: repeat each measurement 3 times and compare the median; the rattle character (low or high frequency) is worth noting too.
- Build 4: new macro `HAL_MOTOR_SPEED_X_RUN` (motor.h) replaces the literal 1800 in `protocol.c`; value **2000** (drive 25 % -> 17 %, weaker), `HAL_MOTOR_SPEED_X` back to 2000, build id `26122703`. File `firmware/releases/4_xrun2000_build-id-26122703_flash-me.uf2`, hex sha256 `e0d96e0cd9742...`, 2 differing bytes versus Build 2. Next one-line experiments: change only `HAL_MOTOR_SPEED_X_RUN` (e.g. 1600 stronger, 2100 weaker).
- To test: first, with the current firmware, 3 x m3, m4, m5 (baseline spread); then flash Build 4 and repeat the same 3 x m3, m4, m5, plus a 50 mm X line. Risk: weaker X drive may stall (hard limit / red LED, power cycle, flash `2_...`).

## Build 4 flashed (not yet measured), Build 5 prepared (2026-12-27)

- **Correction:** an earlier version of this entry listed m3 = 3, m4 = 3, m5 = 5 as the result of Build 4. That was wrong: the user measured those on **Build 3**, which drives jobs exactly like Builds 1 and 2 (null experiment, see above). They are a third baseline run. Build 4 is flashed (`$I` = 26122703) but **no measurement has been made on it yet**.
- Baseline spread so far (same job behaviour, single runs, start X0 Y0): m3 = 3, 5, 3; m4 = 5, 3, 3; m5 = 5, 3, 5 (Build 1, Build 3 first run, Build 3 second run). m1 = m2 = 1 every time.
- Build 5 is built but **must not be flashed before Build 4 has been measured**: `HAL_MOTOR_SPEED_X_RUN` **1600** (drive 25 % -> 33 %), id `26122704`, `firmware/releases/5_xrun1600_build-id-26122704_flash-me.uf2`, hex sha256 `675caf964899...`, 3 differing bytes versus Build 2.
- Plan: measure Build 4 (2000) now: 3 x m3, m4, m5 plus a 50 mm X line; then decide about Build 5. If 2000, 1800 and 1600 sound the same, the plain drive value is not the lever and the work moves to the per-axis controlled drive (step c of the handover).

## Build 4 result (2026-12-27)

- Build 4 (`HAL_MOTOR_SPEED_X_RUN` 2000, id 26122703), single runs, start X0 Y0: m3 = 3 (sporadic stop-and-jerk), m4 = 2 (slight rattle), m5 = 5 (high-frequency rattle). 50 mm line not reported.
- Compared with the baseline spread (m3 3..5, m4 3..5, m5 3..5) this is **no effect** of the weaker X drive; m5 is still the problem case, and the rattle character (high frequency, jerking) matches the "isolated full-power burst" hypothesis. Build 5 (1600) stays prepared but is optional: three plain drive values (2000/1800/1600) are not expected to change the structure of the bursts.

## Build 6: diagnostic command `$MID` (2026-12-27, built, not flashed yet)

- Purpose: step 1 of the controlled-drive plan, measure the X motor instead of listening. Jobs behave like Builds 1-3 (`HAL_MOTOR_SPEED_X_RUN` back to the original **1800**); only a new command is added. Build id `26122705`, file `firmware/releases/6_diag-mid_build-id-26122705_flash-me.uf2` (541 blocks, 138 496 bytes, hex sha256 `1158689ce60c...`). Release 4 (2000) and 5 (1600) stay prepared but are not the baseline.
- Command (X motor only, only in Idle, parameters range-checked): `$MID=mode,value,dir,run_ms,total_ms`. `mode 0`: drive continuously at PWM `value` (800..2300, larger = weaker, effective drive `1 - value/2400`) for `run_ms`, then brake, keep sampling until `total_ms` (<= 300). `mode 1`: one normal 8-count burst as the job loop issues it (run_ms ignored but must be 1..200). `dir 1` = positive X, `-1` = negative X. The encoder count is sampled once per ms into a RAM table (no printing during the run), then printed as `[MID:mode,value,dir,run,n]` and `[S:c0,c1,...]` lines (20 per line), then `ok`. Counts are in the direction of travel (positive = moved as commanded). Position bookkeeping (`rel_pos_th`) is re-synced afterwards; GRBL's own X position is **not** updated, so Home afterwards.
- Raw terminal: the Teach panel shows the lines (`<  ...`); the app backend log can also be read at `http://127.0.0.1:8765/api/device/log`.

## Build 6 measured: X motor response (2026-12-27)

Flashed (`$I` = 26122705), 8 runs of `$MID` from X about 100 mm, data in `firmware/analysis/mid_runs.json`, evaluation `firmware/analysis/analyze_mid.py`. 94 counts/mm; drive = 1 - value/2400.

| value | drive | steady speed | 90 % speed after | coast after brake |
|---|---|---|---|---|
| 2200 | 8.3 % | 0 (stuck, 7 counts in total) | - | - |
| 2000 | 16.7 % | 4.31 cnt/ms (46 mm/s) | 16 ms | 24 cnt (0.26 mm) |
| 1800 | 25.0 % | 9.58 cnt/ms (102 mm/s) | 29 ms | 74 cnt (0.79 mm) |
| 1600 | 33.3 % | 14.31 cnt/ms (152 mm/s) | 35 ms | 137 cnt (1.46 mm) |
| 1400 | 41.7 % | 19.47 cnt/ms (207 mm/s) | 36 ms | 194 cnt (2.06 mm) |
| 1200 | 50.0 % | 24.07 cnt/ms (256 mm/s) | 37 ms | 271 cnt (2.88 mm) |

Single normal burst at 1800 (as the job loop issues it): 8 counts reached after 5 ms, but the carriage ends at **16 counts** after about 10 ms (both directions). The brake does not stop it, it coasts as far again as the burst itself; `hal_motor_step()`'s catch-up (`8 + offset`, offset = accumulated error) then shortens the following bursts.

Findings:
- Steady speed is linear in the drive above a dead band: about **0.59 cnt/ms per percent drive**, speed zero at about **9.4 % drive** (value about 2175). At 8.3 % the carriage does not move at all (stiction).
- Speeds are far above the job speed: the feed rate of 1500 mm/min is 25 mm/s = **2.35 cnt/ms**, which a continuous drive reaches at about **13.4 % (value about 2080)**. A pulsed 25 % burst drive is therefore mostly braking and coasting; the motor never runs smoothly at job speed.
- Dynamics: speed follows the drive with a time constant of about 13-15 ms (90 % after 30-37 ms); free coast after braking has a time constant of about 8 ms. A 1 kHz controller is fast enough (about 15x faster than the plant).
- Open question: how smoothly the carriage moves at 10-15 % drive (stick-slip near the dead band) and what starting from rest needs.

## Build 6 measured: dead band (2026-12-27)

Four `$MID` runs of 200 ms from rest (data `firmware/analysis/mid_runs_deadband.json`):

| value | drive | speed over time (cnt/ms) | character |
|---|---|---|---|
| 2150 | 10.4 % | 0.9, 1.1, 0.7, 0.3, 0.1 | starts, then dies out; 78 of 100 ms without any count at the end: **unusable** |
| 2100 | 12.5 % | 1.4 .. 2.7 (windows of 10 ms) | moves but fluctuates by about +-40 % |
| 2050 | 14.6 % | 3.0 .. 3.8 | steady (+-10 %), coast after brake 20 counts |
| 2000 | 16.7 % | 4.3 .. 5.0 | steady, coast 25 counts |

- Lowest *reliable* continuous speed is about **3 cnt/ms (about 32 mm/s)** at about 14-15 % drive, i.e. **above** the job speed of 25 mm/s (2.35 cnt/ms) and far above a minor-axis speed (for example 0.4 cnt/ms in `G01X5Y30`). A plain continuous drive therefore cannot produce slow X motion; slow motion has to be made from short runs at a reliable drive (about 15 %) with brakes in between, with the stops placed by position feedback (the encoder), not a fixed 8-count burst. That is what a controller has to do: run at about 14-15 %, predict the coast (20-25 counts at that speed, 8 ms time constant) and brake early.
- The current job drive (1800, 25 %) makes bursts with about 8 counts of overshoot, 2.5x the drive needed.
- Next without flashing: `$MID=1,v,dir,1,60` bursts at 2100, 2050, 2000 to see how far and how reliably a normal 8-count burst moves at lower drive (overshoot and start from rest).

## Build 6 measured: bursts at lower drive; Build 7 `$PUL` (2026-12-27)

Single normal 8-count bursts (data `firmware/analysis/mid_runs_bursts.json`):

| value | drive | 8 counts reached | final | note |
|---|---|---|---|---|
| 1800 (job) | 25 % | 5 ms | 16 | overshoot 8, settled after about 10 ms |
| 2000 | 16.7 % | 6-7 ms | 12-13 | overshoot 4-5 |
| 2050 | 14.6 % | 7 ms | 12-13 | overshoot 4-5 |
| 2100 | 12.5 % | 8 ms or never | 5 and 10 | **one burst stopped at 5 counts**: the stall watchdog (`hal_motor_stall_detection`, no count in 1 ms) fired, it declares a hard limit: with a weak drive the watchdog is the next trap |

- Build 7 (`$PUL`) is a listening aid: a train of identical bursts of X without the planner, so pulse shapes can be compared cleanly. `$PUL=value,counts,period_ms,n,dir`: n bursts (1..300) started every period_ms (8..200, n*period <= 3000 ms), each braking after `counts` (2..24) encoder counts at PWM `value` (800..2300), dir +1/-1. Prints `[PUL:... moved=<counts incl. coast> incomplete=<bursts that had not finished before the next one>]`. Clears the limit flag and re-syncs `rel_pos_th` at the end; Home afterwards. Jobs unchanged (`HAL_MOTOR_SPEED_X_RUN` 1800).
- Build id `26122706`, file `firmware/releases/7_diag-pul_build-id-26122706_flash-me.uf2`, hex sha256 `4bf7f289f5f2...`.

## Build 7 measured: pulse trains (2026-12-27)

Six `$PUL` trains of 2 s (rating 1 quiet .. 5 rattling, character, `moved` counts per pulse; `incomplete=0` everywhere):

| # | command | drive | pulse | rate | rating | moved per pulse | mean speed |
|---|---|---|---|---|---|---|---|
| 1 | `1800,8,20,100,+` | 25 % | 8 | 50 Hz | **5**, high | 16.6 | 0.83 cnt/ms |
| 2 | `2050,8,20,100,-` | 15 % | 8 | 50 Hz | 4, high | 11.6 | 0.58 |
| 3 | `2050,4,10,200,+` | 15 % | 4 | 100 Hz | **2**, high | 6.1 | 0.61 |
| 4 | `2050,16,40,50,-` | 15 % | 16 | 25 Hz | 4, dull | 23.1 | 0.58 |
| 5 | `2050,8,80,25,+` | 15 % | 8 | 12.5 Hz | 4, dull | 11.4 | 0.14 |
| 6 | `1800,8,80,25,-` | 25 % | 8 | 12.5 Hz | 5, high | 17.1 | 0.21 |

- Trains 2, 3 and 4 move at the same mean speed (about 0.6 cnt/ms, comparable to X as a minor axis); only **small, frequent pulses (3) are much quieter (2)** than larger and rarer ones (4). The softer drive helps a little (1 -> 2: 5 -> 4). Today's job pulse (train 1) is the loudest, together with the strong sparse one (6).
- Direction for the firmware: split each 8-count X step into smaller, more frequent sub-bursts at about 15 % drive (4 counts, about 10 ms spacing) instead of one 8-count burst at 25 %. It keeps the GRBL step structure (8 counts per step) and only changes how the HAL delivers them.
- To pin down before coding: how far smaller/more frequent keeps getting quieter (3 counts / 8 ms, 2 counts / 8 ms), whether the drive still matters at small pulses (1800 / 2000 / 2100 with 4 counts / 10 ms), and the direction dependence (the trains alternate +/-; train 3 repeated with -).

## Build 7 measured: smaller pulses; Build 8: gentle X stepping (2026-12-27, built, not flashed yet)

Second `$PUL` round (all `incomplete=0` except the last): 2050,4,10 (other direction) 2-3 hell (6.0 counts/pulse); 2050,3,8 = 2 dull (4.75); 2050,2,8 = 1-2 hell (3.3); 1800,4,10 = 3 (10.7); 2000,4,10 = 2-3 (7.6); 2100,4,10 = 2 dull but `incomplete=7` of 200 (weak drive loses pulses). Result: small pulses (2-4 counts) at about 15 % drive are quiet (1.5-2.5) in both directions, 25 % drive is louder (3), 12.5 % is quiet but unreliable.

- Build 8 (id `26122707`): `hal_motor_step_gentle()` delivers one X step (8 counts + catch-up) as sub-bursts of `HAL_MOTOR_GENTLE_CHUNK` = 4 counts at `HAL_MOTOR_GENTLE_SPEED` = 2050 (about 15 % drive) with `HAL_MOTOR_GENTLE_GAP_MS` = 3 ms between them. The first sub-burst is started like a normal step, the following ones by the 1 ms tick (`hal_motor_stall_detection`); `hal_motor_get_state()` keeps reporting DRIVEN until the whole step is done, so the stepper loop is unchanged. A normal `hal_motor_step()` restores the previous speed.
- Used when **X is the minor axis of the block** (`0 < x1 < y1` in `stepper.c`, new `x_gentle`): m5 (X5 Y30) yes; m3 (X100 Y5), m4 (X100 Y30), X alone, homing no. Everything else drives as before (X run speed 1800).
- Cost: a gentle X step takes longer (two sub-bursts plus a pause, about 20 ms), i.e. slower X in those moves; the Y bursts are not affected.
- File `firmware/releases/8_gentle-x-minor_build-id-26122707_flash-me.uf2`, hex sha256 `5e68724bb860...`.
- To test: 3 x m5, then 3 x m3, 3 x m4 (to see nothing else changed), start X0 Y0, the same listening scale; note the duration of m5 and whether the 5 mm in X really arrive (the pen rectangle and an X5 Y30 line on paper).

## Build 8 measured (2026-12-27)

Flashed (`$I` = 26122707). Start X0 Y0, tool up, three runs each:

| | run 1 | run 2 | run 3 | duration | earlier (unmodified behaviour) |
|---|---|---|---|---|---|
| m5 `G01X5Y30F1500` (X minor, gentle active) | 2 dull | 3 brighter | 3 duller | 2.2 s each | 5, 3, 5, 5, 3, 5 (six runs on Builds 1/3/4) |
| m3 `G01X100Y5F1500` (X major, not gentle) | 3-4 bright | 3-4 | 3-4 | 5.1 s | 3, 5, 3 |
| m4 `G01X100Y30F1500` (X major, not gentle) | 3-4 bright | 3-4 | 3-4 | 5.0 s | 5, 3, 3, 2 |

- m5, the target case, improved from about 4.3 (mean of six single ratings) to about 2.7; the rattle is duller and the move still takes 2.2 s. m3/m4 unchanged as expected (not gentle), the scatter is just smaller.
- Gentle stepping cannot simply be applied to X-major moves: an X step then takes about 17-20 ms (two sub-bursts plus pause) and X would run about 4x slower than today (m4 would take 20 s instead of 5 s).
- Still open: the remaining noise of X-major coupled moves (3-4, "bright"), where isolated Y bursts interrupt otherwise continuous X motion (X alone, m1, rates 1); candidate: the same idea for Y, which needs a `$MID` style measurement of the Y motor first.
- Not yet checked: pen rectangle / diagonal line quality with Build 8, and a real job.

## Build 8 with a mixed test drawing (2026-12-27)

`examples/pen-test-mixed.svg` (steep lines, zigzag, shallow lines, 45 degree line, circle r = 8) drawn with Build 8:
- Noise: the **45 degree line was the loudest**; the more the lines have a share of X, the louder the axes become (loudest at equal X and Y). The steep lines are not the loudest, so gentle stepping (active for `x1 < y1` in *steps*, i.e. up to about 68 degrees from vertical, 45 degrees included) is not enough where both axes move at a similar rate.
- **Geometry defect:** the circle is not round (like a square with rounded corners) and does not close at the right-hand start/end point. The SVG parser is not the cause (circle flattened to 32 segments, sag 0.04 mm). Needs an A/B with the unmodified behaviour (Build 2) to tell whether the firmware change or the machine/old firmware causes it: `examples/circle-test.svg` (r = 20 circle touching a 40 mm square, small r = 8 circle).

## Circle test A/B and Build 9: fix for lost X counts in gentle mode (2026-12-27, built, not flashed yet)

- `examples/circle-test.svg`, photos `firmware/analysis/circle-test_build2.jpg` and `_build8.jpg` (local, not committed): Build 2 draws both circles round and closed, the square is right. **Build 8** distorts the r = 20 circle into a polygon-like shape that does not close, and the small circle into an open "J"; only the square (single-axis moves, gentle never active) is correct. Gentle stepping loses X counts.
- Cause (code reading, to be confirmed by `$POS`): in `st_execute_next_step()` the X branch and the Y branch are independent `if`s, both can start in the same call, and afterwards only `motor_current` (the last one started, usually Y) is waited for. The original X burst is short, so this goes unnoticed; a gentle X step takes about 17-20 ms, so the next X step is issued while the previous one still has sub-bursts pending, and `hal_motor_step_gentle()` discards them (`sub_remaining = 0`). The catch-up (`offset`, clipped at +8) cannot make up the lost counts.
- Build 9 (id `26122708`): `st_execute_next_step()` now waits (re-arms the timer for 1 ms) while `HAL_MOTOR_X.sub_active` and X is still DRIVEN, i.e. until the whole gentle step has been delivered. New diagnostic `$POS` prints the encoder position and the commanded position of X and Y: `[POS:X rel=<encoder> th=<commanded> Y rel=... th=...]`; the difference `rel - th` is the accumulated error (counts; 94 per mm for X).
- File `firmware/releases/9_gentle-wait-fix_build-id-26122708_flash-me.uf2`, hex sha256 `3fc17640ef90...`.
- To test: Home, `$POS` (reference), draw `circle-test.svg`, `$POS` again, compare the drawing with the Build 2 photo.

## Build 9 hung; real cause found; Build 10 (2026-12-27, built, not flashed yet)

- Build 9 (id 26122708) hung on the first job: pen moved, then no X/Y motion, LED stayed blue with status `moving`. `$POS` after Home gave `X rel=13 th=24`, so Home leaves a lag of 11 counts.
- **Root cause (also of the Build 8 geometry defect):** the 1 ms tick `watchdog_callback()` (which runs `hal_motor_safety_checks()` and the stall detection) is **commented out** in `hal/timer.c` (`//watchdog_callback();`). My sub-burst scheduler was hooked into that tick, so it never ran: of each gentle X step only the first sub-burst of 4 counts was delivered (the second never started, `sub_remaining` stayed > 0). In Build 8 this shortened X (the squashed circles in the photos) and probably also explains the quieter m5 (X moved less); in Build 9 the new wait on the pending step waited forever. **The Build 8 noise improvement of m5 is therefore not reliable** (X was short) and has to be measured again with a correct build. The Build 8 UF2 must not be used for drawing.
- Side finding: the original stall detection and hard-limit watchdog tick is not active in this firmware (only the stepper loop's own counter for `motor_current`), so the "false stall" trap noted earlier does not apply unless the tick is enabled.
- Also found: `st_execute_next_step()` runs inside the 1 ms timer interrupt (`timer_trigger()`), and `_delay_ms()` resets the tick counter.
- Build 10 (id `26122709`): the scheduler is its own function `hal_motor_gentle_tick()`, called from `Timer1Handler` every ms (no dependency on the disabled watchdog); the wait in `st_execute_next_step()` got a safety limit of 100 ms (then the pending sub-bursts are dropped and X stopped) so it can never hang the machine again. `$POS` stays. Release 9 was removed from `firmware/releases/` (hung), 8 stays only as documentation.
- File `firmware/releases/10_gentle-tick-fix_build-id-26122709_flash-me.uf2`, hex sha256 `a3fee114da76...`.

## Build 10 flashed and measured (2026-12-27)

- Flashed, `$I` = 26122709, no hang. `examples/circle-test.svg` (photo `firmware/analysis/circle-test_build10.jpg`, local): **both circles round and closed, the 40 x 40 mm square measures 40 x 40**, i.e. the geometry is as good as Build 2 again.
- `$POS` after Home: `X rel=14 th=24` (lag of 10 counts left by Home); after the whole circle test: `X rel=-7779 th=-7776 Y rel=11 th=0`. X error `rel - th` went from -10 to -3 counts, i.e. the job added only +7 counts (0.07 mm) of net error over about 7800 counts of travel; Y ends 11 counts (0.05 mm) off. No lost counts.
- Noise of the whole drawing: **4** (user). Not yet compared with Build 2 on the same drawing, and the m3/m4/m5 measurements with a *correct* gentle stepping are still to be made (the Build 8 values are void, see above).

## Build 10: noise with correct gentle stepping (2026-12-27)

The rating is the user's judgement of **how broken / unnatural the axes sound** (the user is a former PLC engineer who commissioned many axes; a healthy axis sounds smooth and natural). Three runs each, start X0 Y0:

| | Build 10 note | duration | earlier (unmodified behaviour) |
|---|---|---|---|
| m5 `G01X5Y30F1500` (X minor, gentle active) | 2-3 in all runs | 3 s | 5, 3, 5, 5, 3, 5, (4 on Build 4) |
| m4 `G01X100Y30F1500` (X major, normal) | **5** in all runs | 5 s | 5, 3, 3, 2 |
| m3 `G01X100Y5F1500` (X major, normal) | **4** in all runs | 5 s | 3, 5, 3 |

- Gentle stepping works as intended where it is active (m5 about 2.5 vs about 4.3), but it only covers X-minor moves. Coupled moves with X as the major axis (m3, m4, the 45 degree line, the circle) still sound 4-5 and are the larger part of real drawings. The whole `circle-test.svg` job was rated 4.
- The consistent 4-5 in m3/m4 (all runs identical) suggests the real problem is the structure of the drive (alternating 8-count bursts of X and Y at 25 %/37 % drive with brake, no velocity or position servo), not a parameter. Candidate: a real servo drive (1 kHz position loop per axis with velocity feed-forward and friction compensation, synchronised trajectory from the planner block). Needs the Y motor measured like the X motor first.

## Build 11: servo drive experiment `$VS` / `$VP`, `$MID` for Y (2026-12-27, built, not flashed yet)

- Decision (user, 2026-12-27): the goal is an axis that **sounds healthy**; implement a real servo drive step by step. Stages: (1) measure Y like X, (2) single-axis servo test, (3) two axes on one line, (4) use it for the planner blocks instead of the 8-count bursts.
- `$MID=mode,value,dir,run_ms,total_ms[,axis]`: optional 6th parameter axis (0 = X, 1 = Y) to measure the Y motor.
- `$VS=dx,dy,v_mm_s,acc_mm_s2`: servo move of dx, dy **encoder counts** (positive = CCW command direction; X 94.08 counts/mm, Y 233.12 counts/mm) at path speed v with a trapezoidal profile, blocking, Idle only, limits +-3000 counts, v 2..60 mm/s, a 20..2000 mm/s^2. Runs in the 1 ms timer interrupt (`hal_servo_tick()`): reference s(t) along the path, per axis `u = sign(vref) * (d0 + kff * |vref|) + kp * err + ki * integral(err)` (in % drive, held at rest with `sign(err) * d0` when |err| > 1.5 counts), PWM value `2400 * (1 - |u| / 100)`, drive limited to 45 %, direction by the sign of u, brake below 1 %. Abort: following error > 300 counts (result 2), stuck (result 3), 15 s (result 4); result 1 = done (error <= 3 counts for 30 ms, or 500 ms hold). Position sync afterwards; Home after use.
- `$VP=d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy`: set the parameters at run time (default `10,1.69,0.30,0` for both axes; X from the measured characteristic: dead band 9.4 %, 1/0.593 = 1.69 % per count/ms). Output of `$VS`: `[VS:result= n= dec= ms=]` and the logs `[XP:...]` `[YP:...]` (position counts) and `[XU:...]` `[YU:...]` (drive in 0.1 %), every `dec` ms.
- Backend: raw command reply limit raised to 400 lines and the read timeout to 15 s (the diagnostic commands block the firmware for seconds); the app has to be restarted for it.
- File `firmware/releases/11_servo-test_build-id-26122710_flash-me.uf2`, id `26122710`, hex sha256 `0b6c9d746def...`. Job behaviour is unchanged from Build 10.

## Build 11 measured: X servo sounds healthy; Y characteristic; Build 12 (2026-12-27)

Data: `firmware/analysis/build11_session.json` (all commands and replies), `mid_runs_Y.json`.

- **X servo, six `$VS` moves** (1000/500/300 counts at 25/10/4 mm/s, both directions): all `result=1`; user notes **2, 1, 2, 1, 1, 1** (how healthy the axis sounds; on the old burst drive m3/m4 got 4-5). Tracking: maximum following error 12-18 counts (0.13-0.19 mm), rms 6-9 counts, final error <= 2 counts. Cruise drive 13.8 % at 25 mm/s, 10.7 % at 10 mm/s and about 9 % at 4 mm/s (so even 4 mm/s runs continuously at the dead band, no stick-slip audible). Distances were too short for a careful rating (user).
- **Y motor** (continuous drive, same 8 runs as X): steady speed 0.73 / 3.58 / 9.91 / 15.07 / 21.22 / 25.76 cnt/ms at 8.3 / 16.7 / 25 / 33.3 / 41.7 / 50 % drive (233 counts/mm: 3 / 15 / 43 / 65 / 91 / 110 mm/s); slope above 16 % about 0.63-0.69 cnt/ms per %, dead band about 8-9 %; 90 % speed after 14 / 24 / 31 / 36 ms at 25 / 33 / 42 / 50 %, i.e. faster than X at low drive. Y moves at 8 % already, X does not.
- **Measurement artifact, Y coast:** `current_steps` counts with the sign of `motor->direction`; after the brake (`STOP`) every count takes the else branch, so for the non-inverted Y encoder the coast counts come out negative (coast -87 counts at 25 %) although the carriage keeps moving forward (X has `inv_encoder`, its coast counts come out positive, correct). Y coast is therefore +87 counts (0.37 mm at 25 %), +273 (1.17 mm) at 50 %. `rel_pos`, which the servo uses, is not affected.
- Build 12 (id `26122711`): Y defaults `d0 9.0, kff 1.58, kp 0.12, ki 0` (kp in the same % per mm as X: 0.30 * 94.08 / 233.12), `$VS` limits raised to X +-9000 counts (95.7 mm), Y +-6000 counts (25.7 mm), timeout 30 s. File `firmware/releases/12_servo-xy_build-id-26122711_flash-me.uf2`, hex sha256 `a506dbabe641...`.

## Build 12 measured: coupled moves sound healthy, hum at the end; Build 13 (2026-12-27)

Data: `firmware/analysis/build12_session.json`. Notes by the user (how healthy the axis sounds, 1 best):

| move | during the move | at the end |
|---|---|---|
| X 6000 counts fwd / back (64 mm, 25 mm/s) | 2-3 / 2-3 | - |
| Y 4000 counts fwd / back (17 mm) | 1-2 / 2 | - |
| C1/C2 `200,3000` m5-like, fwd / back | 2 / 2 | **5** loud hum / 4 hum |
| C3/C4 `3000,2231` m4-like, fwd / back | 2+ / 1-2 | 4 hum / 3 quiet hum |
| C5/C6 `3000,373` m3-like, fwd / back | 2-3 / 2 | - |
| C7/C8 `1200,2972` 45 degrees, fwd / back | 2-3 / (2-3) | **5** loud beep / 4 beep |

- The coupled moves m5, m4, m3 and the 45 degree line, the worst cases of the burst drive (4-5), now sound **2 (1-2 to 2-3)** while moving: the servo drive solves the original problem.
- Hum/beep at the end: in the hold phase the drive flips between about +10.6 % and -10.6 % within a few ms (for example `10.6 10.6 -10.6 -10.6 10.6 ...`) while the error hunts +-2..3 counts: the friction compensation `sign(err) * d0` with a threshold of only 1.5 counts, a limit cycle. Moves that end with an error already close to zero (for example `-3000,-2231`) have no hum.
- Build 13 (id `26122712`): dead zone with hysteresis at rest: no drive (brake) while `|err| <= dz`, until `|err| > 2.5 * dz`; `dz` = 4 counts for X (0.04 mm), 8 counts for Y (0.034 mm), new field `dz` in `hal_servo_params_t` (compiled in, not in `$VP`); the integrator is cleared in the dead zone; the end of a move is detected by both axes being in hold for 30 ms (or the 500 ms hold timeout).
- File `firmware/releases/13_servo-deadzone_build-id-26122712_flash-me.uf2`, hex sha256 `46db79c753f4...`.

## Build 13 measured: no more hum; Build 14 servo in jobs (2026-12-27)

Data: `firmware/analysis/build13_session.json`. Eight `$VS` moves (B1-B8, different lengths and angles): notes **1-2 during the move and 1-2 at the end** (B4/B7/B8: 1). The hum and beep at the end are gone, final error X <= 1 count, Y <= about 20 counts (0.09 mm), the drive flips sign at most once.

- Build 14 (id `26122713`): the servo drive runs normal jobs. In `st_prep_buffer()` consecutive X/Y-only planner blocks (no Z steps, state CYCLE, no homing/jog) are queued as path segments (`hal_servo_push`, counts = steps * 8, signs from the direction bits, speed = `programmed_rate` / 60, capped at 40 mm/s). The servo reference runs on continuously across segments (no stop and go per 1.6 mm piece): junction speed = min(v) * cos(angle)^4 (0 for corners of 90 degrees or more), a backward pass over the queue (16 segments) lets every segment brake down to what its successor allows, acceleration 300 mm/s^2, creep speed 2 mm/s. Planner blocks are discarded when the servo has finished them (the last one only after both axes rest in their dead zones), so the machine reports Idle only when it really stands.
- Z (tool) blocks, homing, jogging, mat commands keep the burst drive and wait until the servo queue is empty. Following error above 300 counts: servo stops, queued blocks are dropped, `[SERVO:fault=2]` is printed.
- `$VM=0` switches jobs back to the old burst drive without reflashing, `$VM=1` to the servo (default 1). `$VS`/`$VP` still work (same code, one segment).
- File `firmware/releases/14_servo-jobs_build-id-26122713_flash-me.uf2`, hex sha256 `f9502cb7817e...`. Not yet tested on the machine.

## Build 14 measured; Build 15 (2026-12-27)

Photo `firmware/analysis/Build14.jpg`. Build 14 (servo in jobs): note **2+** on both drawings, much quieter than the burst drive; X judders a bit, Y has a light hum for the first time. 40x40 square correct; circle round, touches left and right edges perfectly, slightly shifted at the bottom.

- Hypothesis: when the wanted drive drops below the dead band d0 (reference slower than the slowest continuous speed, or negative error correction) the drive either stops or runs too fast: stick-slip of the minor axis (X judder, Y hum), and it lets following errors grow to some tenths of a mm (bottom offset).
- Build 15 (id `26122714`): below d0 (but >= 1 %) the drive is time-proportional: 1 kHz pulses of d0 with a pulse density that gives the wanted mean drive (accumulator per axis). Everything else as Build 14. File `firmware/releases/15_servo-pulsed_build-id-26122714_flash-me.uf2`. `$VM=0` is still the fallback to the burst drive.

## Build 15 measured; Build 16 with A/B switch and job log (2026-12-27)

Photo `firmware/analysis/Build15.jpg`. Build 15 (pulsed drive): clearly quieter (good), but X moving alone is visibly not smooth (high-frequency jitter, no sound), Y sounds strained ("needs a lot of force"), the big circle is not better than Build 14 (offset towards one side of the square, circle line leaves the square at one side by about 0.5 mm; small hook at the start of the square).

- Conclusion: the pulses (1 kHz, braking between them) are a mixed bag; the circle offset is not a stick-slip effect (same in Build 14 and 15), so it must be a systematic following error. Need data instead of guesses.
- Build 16 (id `26122715`): `$VQ=0` / `$VQ=1` switches the pulsed drive off / on at run time (0 = Build 14 behaviour), `$VT=1` starts a job log, `$VT=0` stops it and prints per 200 ms of driving: mean and maximum following error of X and Y (`[EXMEAN:] [EYMEAN:] [EXMAX:] [EYMAX:]`, counts). Default: pulsed drive on. File `firmware/releases/16_servo-ab-log_build-id-26122715_flash-me.uf2`.

## Build 16 measured (2026-12-27)

Data `firmware/analysis/build16_log.txt` (two `$VT` logs: A = pulsed, B = `$VQ=0`), photos `Build16_A.jpg`, `Build16_B.jpg`. Both runs: X alone judders (high frequency, silent), A: Y strained, B: Y better but still a bit heavy. Burst Build 10 circle was better closed/centred (`circle-test_build10.jpg`).

- Following error during the circle test: X max 13-20 counts (0.14-0.21 mm), mean within +-8; Y max mostly 5-30, with repeated spikes of 52-69 counts (0.22-0.30 mm), mean within +-20. So tracking is decent, but Y has stick-slip jumps and the circle does not close exactly (double line at the end, about 0.3-0.5 mm).
- Pulsing does not help X (identical judder with and without) and makes Y worse: keep `$VQ=0` as the better setting.
- Hypothesis for the X judder: loop too stiff for the motor lag: kp 0.30 %/count * 0.593 count/ms per % = 0.18 /ms (about 28 Hz) against a motor time constant of 14 ms: under-damped oscillation at some tens of Hz. Test without reflashing: `$VP=10,1.69,0.12,0,9,1.58,0.12,0` (X kp 0.12).

## Build 16 with kp tuning; Build 17 (2026-12-27)

Run-time tests with `$VP`/`$VS` (X alone, 32 mm): X kp 0.12 judders much more than 0.30; kp 0.6 better than 0.30; kp 1.0 clearly worse than 0.6 (so the judder is stick-slip, not loop oscillation: a stiffer loop helps up to about 0.6). With X and Y at kp 0.6, `$VQ=0`: sounds fine, circle round and touching all four sides of the square, closes (photo `Build16_C.jpg`), but feels slower than the original firmware.

- Build 17 (id `26122716`): defaults X and Y kp 0.60, pulsed drive off by default, job speed factor `$VF` (default 1.4: the app's F10 = 25 mm/s becomes 35 mm/s; range 0.5-2, path speed cap raised to 50 mm/s). File `firmware/releases/17_servo-kp06-fast_build-id-26122716_flash-me.uf2`.

## Build 17 measured; Build 18 speed damping (2026-12-27)

Build 17 (kp 0.6, factor 1.4): faster; user: still feels "forced", `$VS` X alone smooth with minimal visible judder, Y smooth-looking but constrained, coupled move harmonious. `$VS` drive logs (35 mm/s): in both axes the drive swings regularly by about +-3 % around 12-13 % at about 16 Hz (period about 60 ms), no sign flips: a small stick-slip limit cycle of the position loop.

- Build 18 (id `26122717`): speed damping `kd * (vref - vmeas)` (vmeas = position change over 4 ms, counts/ms) added in the moving branch; `$VD=kdx,kdy` sets it at run time, default 0 (= Build 17). File `firmware/releases/18_servo-damping_build-id-26122717_flash-me.uf2`.

## Build 18 measured (2026-12-27)

`$VD=0.5,0.5` vs 0 on `$VS` moves (35 mm/s): drive ripple sd X 2.25 -> 1.98 %, Y unchanged (about 1.9); user: X at kd 0.5 feels worse than 0, Y the same. Decision: kd stays 0 (default), no further tuning of the ripple for now. Build 18 with defaults = Build 17 behaviour; it is the current state to keep.

## Cleanup, Build 19 (2026-12-27)

Build 19 (id `26122718`) = Build 18 behaviour with the experiments removed: gentle sub-burst stepping (scheduler, `x_gentle`, wait in the stepper), `$MID`, `$PUL` and their HAL functions; `$POS`, `$VS`, `$VP`, `$VD`, `$VQ`, `$VF`, `$VM`, `$VT` stay (tuning panel). `HAL_MOTOR_SPEED_X_RUN` stays. Old experiment releases 3-17 and `tools/make-uf2.ps1` removed (they stay in git history); kept: `0_official-1.0_ROLLBACK`, `1_unmodified-build`, `2_build-id-26122701`, `18_servo-damping` (last tested servo build, with the removed code), `19_clean`. Not yet tested on the machine: expected identical behaviour to Build 18.

## Build 19 measured; Build 20 finer log (2026-12-27)

Build 19 (clean) runs, sounds fine. Remaining defect: at one point of the big circle the line leaves the square by about 0.4 mm and start/end do not coincide (double line). The seam is at the right extreme of the circle (x = 45, y = 25) where X reverses and the reference speed of X is near zero: suspicion X stick-slip / reversal at slow reference speed (X stays outside, then catches up). Build 20 (id `26122719`): `$VT` window 50 ms (was 200), to align the following error with the circle position. Test with `examples/circle-only.svg`.

## Build 20 measured: circle-to-square offset still open (2026-12-27, end of day)

Data `firmware/analysis/build20_log.txt` (circle-test, `$VT` 50 ms, only the first 15 s fit into the log: the square and the travel), photo `Build20_servo.jpg`.

- Finding: the big circle alone is perfect, the square is 40x40, but in `circle-test.svg` the big circle sits about 0.3-0.4 mm too far towards one side of the square (leaves the square at the bottom of the photo, slightly inside at the top, perfect left/right); the double line is at the circle's start/end point. Build 10 (burst drive) had the circle centred in the square.
- Servo-level data shows no lost position at the figure boundaries: at the holds (pen up/down) the following error is X about 1 count, Y at most 14 counts (0.06 mm). So the offset is not visible to the servo itself.
- Open hypotheses: (a) servo-specific effect not visible in the encoder (for example the pen-down Z move shifts the carriage, or the travel/start of a figure), (b) mechanics/app (the square itself looks slightly skewed in the photos), (c) X reversal at the circle seam.
- Decisive next experiment (not done yet): run `circle-test.svg` with the old burst drive (`$VM=0`, then `$H`) and compare the photo (`Build20_burst.jpg`) with the servo one. If the burst run also shows the offset: not a firmware problem. If the circle sits correctly: look at what the servo does between figures (extend `$VT` to log the whole job, e.g. only log while the pen is down, or log hold errors per figure).

## Burst comparison; Build 21 resync log (2026-12-28)

Comparison run with `$VM=0` (old burst drive), `circle-test.svg`: the circle is clearly rounder and touches all four sides of the square (no photo taken). So the 0.3-0.4 mm circle offset is specific to the servo drive, not mechanics or app.

- Hypothesis (from code, not yet proven): at every run start `hal_servo_push` re-bases the reference (`sv.ox/oy`) to the measured position if the difference exceeds `SERVO_RESYNC` (40 counts, about 0.2-0.4 mm). If the carriage moved during a pen Z move (burst drive) or while holding, the servo adopts that offset for the rest of the job: invisible in the following-error log, and it would match the offset appearing only after the square/travel in `circle-test.svg`.
- Build 21 (id `26122720`): `$VR=counts` sets the re-base threshold at run time (10..100000, default 40; e.g. `$VR=2000` keeps the reference for the whole job, re-based only after homing/abort/fault). Every re-base prints `[SERVO:resync=dx,dy]` (measured minus reference, counts); with `$VT=1` active every run start prints `[SERVO:start=dx,dy]`. File `firmware/releases/21_resync-log_build-id-26122720_flash-me.uf2`, hex sha256 `126065b80e42...`. Not yet tested on the machine.
- Test: `$VT=1`, `$H`, draw `circle-test.svg`, read the `resync`/`start` lines. Then `$VR=2000`, `$H`, draw again: circle centred = hypothesis proven.

## Build 21 measured: resync hypothesis refuted, offset is not speed dependent below 0.7 (2026-12-28)

Photos `firmware/analysis/Build21_vr2000.JPEG`, `Build21_vf07.JPEG`; data `build21_log.txt` (read from the machine) and `build21_vf07_log.txt` (serial transcript of the whole session, recorded by the app, see `studio/backend/serial_log.py`).

- `$VR=2000`: circle still leaves the square at the bottom (about 0.3 mm or more); in the vr2000 photo also a stray line from the upper left into the square's top-left corner (looks like a travel with the pen down, not seen in the Build 10 burst photo; not yet investigated).
- Transcript of a full `circle-test.svg` run: no `[SERVO:resync=...]` at all, only two run starts with offsets (0,-6) and (-3,11) counts, far below the threshold 40. The re-base hypothesis is refuted.
- Following error over the whole job (`$VT`, 50 ms windows, 15 s): X mean within +-5 counts, max 13 (0.14 mm); Y max about 25 counts (0.1 mm); at the circle bottom Y holds a constant error of 12 counts (0.05 mm) for about 2.3 s while X keeps moving (counts per mm: X 94.08, Y 233.12). So the encoder sees at most about 0.1 mm, while the paper shows 0.3 mm or more: the remaining error is between motor and pen (mat drive / reversal play of Y), or not visible to the servo for another reason. Unproven.
- `$VF=0.7`: picture better than at 1.4, but the circle still goes slightly beyond the square at the bottom. `$VF=0.5`: picture identical to 0.7. So below about 0.7 the offset no longer depends on speed.
- Burst drive (`$VM=0`) draws the circle round and touching all four sides, so the servo drive still differs from it in something that is not speed.

## Circle test variant with reversed direction (2026-12-28)

`examples/circle-test-rev.svg` (big circle 3, 12, 9, 6, 3 o'clock instead of 3, 6, 9, 12, 3), `$VF=0.7`, photo `firmware/analysis/Build21_vf07_rev.JPEG`. Result: circle fits at 3 and 9, slightly outside at 12, clearly outside at 6 o'clock: the same places as with the normal direction. So the offset does not depend on start point or direction; it belongs to the position on the sheet (Y extremes, the lower one worse).
- From the (nearly frontal) photo, rough pixel measurement (+-0.3 mm): the square is not a square. Top edge level, left edge vertical, but the bottom edge rises about 2 degrees to the right and the right edge leans out at the bottom: the bottom-right corner sits about 1.5 mm too high and 1.4 mm too far right. The circle looks about 0.7 mm taller than wide. To be confirmed with a ruler (square sides and diagonals, circle diameters in X and Y).

## Step back; Build 22 encoder error counters (2026-12-28)

New hypothesis (from code reading, not yet measured): the servo loses encoder counts it cannot see. Encoder change-notification interrupt and Timer1 (which now runs the whole soft-float servo tick, the PIC32MX470 has no FPU) both run at priority 1 (`plib_evic.c`, `hal/timer.c`), so an encoder edge cannot interrupt the tick; `hal_servo_push` also disables all interrupts during its float backward pass. If two edges arrive meanwhile, `hal_motor_update_encoder_state` sees a jump of two states (`M_ERR`), drops it and only increments `error_steps`: the motor really moved, the servo thinks it did not and drives on. Y is hit hardest (233 counts/mm: an edge every 123 us at 35 mm/s), X less (94 counts/mm). Would explain: servo only (burst has no heavy tick), Y only, at the Y extremes, invisible in the following error.

- Build 22 (id `26122721`): `$POS` additionally prints `Xerr=` and `Yerr=` (the existing, never shown `error_steps`, cumulative since power-on). File `firmware/releases/22_encoder-errors_build-id-26122721_flash-me.uf2`, hex sha256 `5c35acfd164f...`.
- Test: `$POS`, `$H`, draw `circle-test.svg` (servo, `$VF=1.4`), `$POS`; then `$VM=0`, `$H`, the same job, `$POS`. Yerr growing with the servo and not with burst = cause found; fix would be raising the encoder interrupt priority above Timer1 and shortening the interrupt lock in `hal_servo_push`.
- Found on the way: an existing open-source closed-loop servo firmware for the Maker 1 on the CutcutGo bootloader, `Vitro-Media-Lab/Cricut-Maker-Servo` (vitro-servo 0.1.7, MIT, "early", tuned on one machine). It reports invalid/guessed encoder transitions per channel (`$E`), so its author met the same effect. Candidate for an A/B instead of further own servo work.

## Build 22 measured: the servo loses Y encoder edges; Build 23 fix (2026-12-28)

Data `firmware/analysis/build22_log.txt` (app transcript). Servo job (`circle-test.svg`, `$VF=1.4`): `$POS` afterwards `Xerr=30 Yerr=722`. Burst job: circle perfect, servo circle again clearly beyond the square at the bottom. (The burst value `Yerr=0` means nothing: `hal_motor_step()` resets `error_steps` on every burst step, `motor.c`; in servo mode no Y burst step runs, so the 722 add up over the whole job.)

- Confirmed: in servo mode the encoder interrupt misses edges (722 invalid Y transitions per job, 30 for X), each a jump over two states that the decoder drops. The motor moved, the servo did not see it: the offset on paper that the following error cannot show.
- Build 23 (id `26122722`): change-notification (encoder) interrupt priority 1 -> **6** (`plib_evic.c`, `interrupts.c` `ipl6SOFT`), so it preempts the 1 ms servo tick (Timer1, 1) and USB (4); `hal_servo_push` masks only Timer1 instead of all interrupts while it changes the queue; new cumulative counter `error_total` (never reset) is what `$POS` prints as `Xerr`/`Yerr`. File `firmware/releases/23_encoder-prio_build-id-26122722_flash-me.uf2`, hex sha256 `6b3462ee3a71...`.
- Risk: the button handler shares the change-notification vector and now also runs at priority 6 (it only reads ports and sets an exec flag). The encoder ISR can now interrupt burst-step code in Timer1; checked: no harmful ordering in `hal_motor_step()`.
- Test: `$POS`, `$H`, `circle-test.svg` (servo, `$VF=1.4`), `$POS`, photo. Expected: Yerr stays near 0 and the circle touches the square at 6 o'clock like the burst run.

## Build 23 bricked the application; withdrawn (2026-12-28)

Flashed Build 23: power button lit, no homing, no USB device. The bootloader is untouched (Pause + Power still gives the CutcutGo drive); recovery = flash Build 22 (or the rollback image).

- Cause: `hal/button.c:28` already sets `IPC8bits.CNIP = 1`; `EVIC_Initialize` then ORs `0x1800` into IPC8 with `IPC8SET`, so the real priority became 1 | 6 = **7**, while the handler was declared `ipl6SOFT`. Priority 7 uses the shadow register set (`FSRSSEL = PRIORITY_7`), so the prologue/epilogue do not match the hardware: the first encoder interrupt corrupts the CPU state. My mistake: I did not search for other writers of the CN priority before changing it.
- Build 23 sources reverted to Build 22, the UF2 removed from `firmware/releases/` (stays in git history only as a warning).
- Rule for future interrupt changes: set a priority field with CLR then SET (or the bits struct) in exactly one place, declare the handler with the same level (and SRS for 7), and check the vector prologue in the disassembly before handing out a build.
- Also from the vitro-servo review (see next steps): our encoder ISR reads PORTG separately per motor after testing `CNSTATG`, and clears the flag after the callback; both lose edges independent of the priority.

## Build 24: encoder read fix, priorities unchanged (2026-12-28)

Second cause of lost edges, independent of priority (found in the vitro-servo review, confirmed in our code): `hal_motor_update_callback()` tested `CNSTATG` per motor and then read `PORTG` per motor. Reading PORTG clears the change status of all pins, so when X and Y changed within the same interrupt, Y (checked after X) saw no change, its edge was skipped and the next Y edge became a double step (`M_ERR`, dropped). Burst moves X and Y alternately, so it never showed; the servo moves both at once, so Y loses edges: matches the 722 Y errors of Build 22.

- Build 24 (id `26122723`), only this change, **interrupt priorities exactly as in Build 22** (encoder 1, Timer1 1, USB 4):
  - `hal_motor_update_callback()`: read PORTG once, compare every enabled encoder (CNENG) with its last decoded state, re-read until stable (max 8 passes).
  - Change-notification ISR: flag cleared first and atomically with `IFS1CLR` (encoder) / `IFS1CLR` after the button handler (was a read-modify-write of IFS1, which can also drop other flags, e.g. USB in IFS1 bit 2).
  - `$POS` `Xerr`/`Yerr` now print a cumulative counter `error_total` (never reset).
- Checked in the disassembly before release: CN handler prologue sets IPL 1 (`ori k1,k1,0x400`), `EVIC_Initialize` writes `0x400` to IPC8SET (priority 1), flag clears are single stores to IFS1CLR (`0x40000`, `0x2A000`), PORTG read at `0xBF886620`, CNENG at `0xBF886680`.
- File `firmware/releases/24_encoder-read-fix_build-id-26122723_flash-me.uf2`, hex sha256 `37cfbbbc6e23...`.
- Test: buttons, homing, USB first; then `$POS`, `$H`, `circle-test.svg` (servo, `$VF=1.4`), `$POS`, photo. Expected: Yerr near 0, circle touches the square at 6 o'clock. If Yerr is still large: next step is the encoder priority, done properly (one place, matching declaration).

## Build 24 measured: offset fixed (2026-12-28)

Data `firmware/analysis/build24_log.txt`, photo `Build24.JPEG`. Buttons, homing and USB work. `circle-test.svg` with the servo (`$VF=1.4`): **the big circle touches the square on all four sides, no overhang at 6 o'clock** (user: "perfect"). `$POS` after the job: `Xerr=0 Yerr=4` (Build 22: `Xerr=30 Yerr=722` for the same job).

- Root cause of the 0.3-0.4 mm offset confirmed: the encoder ISR's per-motor `CNSTATG` test / `PORTG` read dropped Y edges when X and Y changed in the same interrupt. The remaining 4 invalid Y transitions per job are probably edges that arrive while the ISR is blocked by the servo tick (same priority); small enough to leave for now, watch `Yerr` in real jobs.
- Build 24 is the current firmware. Next: real jobs from the app.

## Build 24 with pen-test-mixed.svg; speed comparison; curve resolution (2026-12-28)

Photo `firmware/analysis/Build24_pentest.JPEG`, data `build24_log.txt`. User: sound fine; X still jitters slightly in jobs (not during homing); the r = 8 circle shows small facets. `$POS` after the job: `Xerr=0 Yerr=41` (cumulative, 37 in this job; Build 22 had 722 in a shorter job).

- **Facets:** the app flattened curves with a fixed limit of 0.05 SVG units^2, i.e. about 0.22 mm control point distance: a r = 20 mm circle became about 32 pieces with up to 0.1 mm sag, visible as corners. App fix (`studio/frontend/src/renderer/svg/parser.ts`): absolute tolerance `CURVE_TOLERANCE_MM = 0.03` (r = 20: about 130 pieces of 1 mm, sag below 0.01 mm). Tests added.
- **Speed vs original:** from the Build 22 transcript (same `circle-test.svg`, servo `$VF=1.4` then burst): the time between the same commands is 1.7-2.4x shorter with the servo, i.e. the servo at 1.4 runs about twice as fast as the original burst drive. Equal speed would be about `$VF=0.6-0.8`.
- **X jitter:** the X motor runs continuously only above about 32 mm/s (Build 6: dead band 9.4 % drive, stick-slip below); in jobs X often runs slower than that (any line steeper than about 45 degrees, circles), homing runs X fast. So it is stick-slip of the slow axis, the same mechanism as the original rattle, much smaller now.

## pen-test-mixed.svg with finer curves at `$VF=0.8` (2026-12-28)

Photo `firmware/analysis/Build24_pentest_vf08.JPEG`, data `build24_pentest_vf08_log.txt`. App with the 0.03 mm curve tolerance, `$VF=0.8` (path speed 20 mm/s instead of 35). User: circle looks much better (no facets). X not observed this time. `$POS`: Yerr 41 -> 42 (one invalid Y transition in the job).
- "Original speed" means the original Cricut machine with Cricut firmware, not the CutcutGo burst drive. No published pen speed for the Maker 1 found; Cricut only gives relative figures (Maker 1 Fast Mode up to 2x; Maker 4 cuts up to 14.1 in/s = 358 mm/s and is "2x faster than the previous model"). Not measurable any more on this machine (Cricut firmware replaced). Open.

## v1.0 release candidate (build id 26122724, 2026-12-28)

Cleanup of Build 24 into the first release, see `firmware/RELEASE_NOTES.md`.
- Removed (all were off or without effect): pulsed drive `$VQ`, speed damping `$VD` and the `kd` parameter with its speed measurement, re-base threshold `$VR` and the `[SERVO:resync/start]` lines (threshold fixed at 40 counts as before Build 21).
- Default job speed factor `$VF` 1.4 -> **1.0** (user decision: 1.0 = normal, 0.8 = slow, 1.2 = fast).
- New `$VG`: prints all servo settings in one line (for the app's manual mode).
- Kept: `$VF $VM $VP $VS $VT $POS`.
- Interrupt code untouched (only `grbl.h`, `stepper.c`, `system.c`, `motor.c`, `motor.h` changed); checked in the disassembly: CN and Timer1 handlers IPL 1 as in Build 24.
- Releases folder cleaned: only `0_official-1.0_ROLLBACK`, `24_encoder-read-fix` (last tested) and `v1.0_build-id-26122724` remain; older files stay in git history.
- To confirm on the machine before tagging: buttons, homing, USB; `$I` shows 26122724; `$VG`; `circle-test.svg` and `pen-test-mixed.svg` with `$POS` before/after.

## v1.0 confirmed on the machine (2026-12-28)

Data `firmware/analysis/v1.0_acceptance_log.txt`. Buttons, homing, USB fine; `$I` = `[VER:1.1h.26122724:]`; `$VG` = `[VG:10.000,1.690,0.600,0.000,9.000,1.580,0.600,0.000,VF=1.00,VM=1]`; `circle-test.svg` and `pen-test-mixed.svg` drawn, user: everything fits. `$POS` after both jobs: `Xerr=1 Yerr=5`. Tagged `firmware-v1.0`.

## v1.1.0 release candidate (build id 26122801, 2026-12-28)

User wishes: one mat logic for the up/down button and the app, mat always out at power-off, read the carriage sensor, version names X.Y.Z with the build id as build name. See `firmware/RELEASE_NOTES.md`.
- Findings before the change: `sys_position` is never updated by the drives (only by homing), so the old mat move (system motion to X0 Y+-50 Z0 from `sys_position`) was relative in Y (50 mm each way) and the load/unload syncs G-code Y to 0; `$H` (Z and X only) does the same. The shutdown sequence already ejected the mat, but only when `sys.mat_loaded` was set, which only the button did. The `?` report printed no state name during mat moves (`<|MPos:..>`), which the app read as "unknown".
- Changed: `grbl.h` (version, `MAT_LOAD_DEFAULT_MM` 10), `system.h` (mat feed/load/move fields), `motion_control.c/.h` (`mc_mat_move(dy)` replaces `mc_mat_load_unload()`), `protocol.c` (one toggle for button and `$MAT`, eject distance = feed + G-code Y taken before the shutdown homing resets Y), `report.c` (`[FW:]`, `Run` for mat/warm-up/shutdown, `|Mat:` field), `system.c` (`$MAT`, `$IO`). No interrupt code touched; same 49 vector symbols as v1.0.
- Built headless (XC32 4.45, DFP 1.5.259, `-Werror -Wall`): hex sha256 `0aa061c33e527f75e41f278b72cfe2228485a78fe144770d00a3e6e2c96cefeb`, file `releases/v1.1.0_build-id-26122801_flash-me.uf2` (603 blocks, sha256 `dc4c63fd118101b3bb52f2150bfb1ceabe436aa92d51d788f8249e74b5c420c2`).
- App side: shows "Firmware 1.1.0", loads/ejects with `$MAT` on 1.1.0+ (G-code moves stay for older firmware), takes the mat state from every `?` report, service view "Sensor / Eingänge" polls `$IO` every 0.5 s when "Sensor anzeigen" is on.
- To test on the machine: `$I` shows `[FW:1.1.0:26122801]`; button load/unload (10 mm now) and the app's mat state follows within 2 s; app load, then power off (hold 4 s) -> mat comes out; app load, jog Y +20, power off -> mat fully out; a pen job still lands where it should; "Sensor anzeigen": cover/uncover the carriage sensor and note which value changes.

## v1.1.0 on the machine, v1.1.1 (build id 26122802, 2026-12-28)

User test of 1.1.0: mat load/unload with the button works and the app follows ("funktioniert sehr gut in Kombination mit der Software"). Faults: power-off does not eject the mat; `$IO` shows no analog values (all inputs "–"); ports read fine, RG6/RG7 toggled (encoder pins).
- Power-off: the wait `while (Y state != IDLE)` ended after the first step of the burst drive (Y is IDLE between steps, the next step comes from a timer), then `stepper_deinit()` stopped the move. Already so in CutcutGo 1.0. Fix: `st_block_active()` (planner block still running) in the wait and in the mat state toggle.
- `$IO`: `CLK_Initialize` disables the ADC module (`PMD1 = 0x1101`, AD1MD = bit 0, PMD not locked), its registers ignored the setup and DONE never came (-2 = timeout, shown as "–" by the app, now as a red "×"). Fix: `PMD1CLR` before, `PMD1SET` after the reading.
- Step control reset to normal after a mat move.
- Built: hex sha256 `06e21922dc85b5552f9e4717f1b63a3c5e78ce7032922f025bc87a498dc0e5e4`, `releases/v1.1.1_build-id-26122802_flash-me.uf2` (604 blocks, sha256 `21dd04eba3fdf9edbcae35e2acd1310f9243570b76331cebf0e2de6b6c3ef0cd`). No interrupt code touched, 49 vector symbols as before.
- App: manual Y jog has no limit any more in either direction (mat = endless axis); Home ($H) makes the current position Y=0. X stays >= 0.

## v1.1.1 on the machine, carriage sensor search, v1.1.2 (build id 26122803, 2026-12-28)

User: mat with button, app and power-off works ("funktioniert jetzt top"). Sensor: nothing changes with a paper slip or a flashlight under the colour sensor, no light under the carriage. Pressing clamp A down by hand toggles RG12 = tool 1 encoder A (the motor is back-driven), not a sensor.

`$IO` (1.1.1, idle): `TRISA=C6FF TRISB=F3BF TRISC=F01E TRISD=FFD8 TRISE=03EF TRISF=000D TRISG=F3CF`, `[AD:765,553,556,1007,641,0,1022,656,1004,639,-1,-1,-1,-1,15,600,-1,-1,-1,-1,1019,1,196,307,1020,1020,16,193]`.
- Every implemented pin driven as output belongs to a motor (RB6, RD0-2, RD5, RF1, RF8, RF12) or a button LED (RB10, RB11, RE4, RF4, RF5, RF13). So the firmware drives nothing that could power or light the sensor; whatever the Cricut firmware switched for it is an input (floating) here.
- Channel-to-pin map from the device pack (`edc/PIC32MX470F512L.PIC`): AN0-15 = RB0-15, AN16-19 = RG6-9, AN20 = RE2, AN21 = RE4, AN22 = RE5, AN23 = RE6, AN24-26 = RD1-3, AN27 = RE7.
- Several inputs read 550-650 (RB1, RB2, RB4, RB7, RB9, RB15): floating or high-impedance, possibly showing the previous channel's charge with 15 TAD sampling. RE5/RE6/RE7 read 196/307/193 (0.63/0.99/0.62 V), candidates for real analog signals.
- v1.1.2: two conversions per channel at 31 TAD, the second counts; inputs on digital or output pins are skipped (1.1.1 sampled RE4 = blue LED and the motor outputs). Hex sha256 `1e0dd1149fe514f3c8b0f09bcb2498b7a410cb74d36cbd3ea8c8494e3dbe2091`, `releases/v1.1.2_build-id-26122803_flash-me.uf2` (605 blocks, sha256 `7ae07d8f45abbe2ffbdb4686873035c47436fbc327f014faf579ebe634bb72eb`). No interrupt code touched, 49 vector symbols.
- Next for the sensor: measure the voltages on the three wires of the sensor cable (machine on, idle) and match them with the `$IO` values; then decide which input pin may be switched to power the sensor. No unknown pin is driven blind.

## Colour sensor found, v1.2.0 (build id 26122804, 2026-12-28)

User: the sensor cable is not reachable for a multimeter. Instead: Vitro-Media-Lab/Cricut-Maker-Servo (MIT) reads the carriage sensor on the same Maker 1 for print-then-cut. Their `hal/pic32mx470/hal_pic32.c` and `board.h`: ISL29125 RGB light sensor on a bit-banged two-wire bus, SCL RA2 / SDA RA3 (schematic J500 pins 3 and 2); light switched by RF2 pulled low ("found on the author's machine with $PIN, 15 November 2026"). That explains the empty search: the sensor is digital (I2C), not analog, and nothing in CutcutGo powered the light. On this machine `$IO` (1.1.1) showed RA2/RA3 inputs reading high (idle I2C bus) and RF2 input reading high (light off), consistent.
- v1.2.0: `$LIGHT`, `$SN` (see release notes), all in `system.c`, polled, no interrupt code touched, 49 vector symbols. Hex sha256 `3b67e495cfc3e72f385dbf4bd78fbac9a5db2136a5b090bf7977f2e6f08cc914`, `releases/v1.2.0_build-id-26122804_flash-me.uf2` (620 blocks, sha256 `8eb3ab67ab175e1503a593777931be7b3b182005776e759be8c380c42cee3f1f`).
- App: service card "Farbsensor": red/green/blue live (0.5 s), colour swatch, light button, range fein/hell; the `$IO` view moved below as "Pins (Diagnose)", collapsed.
- To test: `$SN` gives numbers (not `ERR=nak`); `$LIGHT=1` lights the underside; with the light on, white paper vs. black marker under the carriage changes the values clearly.

## v1.2.0 on the machine (2026-12-28, evening)

User: `$LIGHT=1` / `$LIGHT=0` switch the light under the carriage (confirmed). `$SN` and the "Farbsensor" card not reported yet: first thing next session. Next session also: compare with the current Vitro-Media-Lab/Cricut-Maker-Servo in detail (start prompt in `docs/NEXT_SESSION.md`).

## Vitro-Media-Lab/Cricut-Maker-Servo compared with our firmware (2026-12-29)

Source: `git clone` of https://github.com/Vitro-Media-Lab/Cricut-Maker-Servo into `D:\Git\private\vitro-servo-latest` (outside this repo, read only, nothing built or run). **HEAD is `6104ab9` (2026-11-30, firmware 0.1.7), the same commit as the earlier review in `vitro-servo-review/src`: there is no newer upstream state.** On Windows `core/aux.c` and `core/aux.h` cannot be checked out (reserved device name `AUX`); read them with `git show HEAD:core/aux.c`. Vitro is a separate integer-only core (no GRBL code), not a fork of CutcutGo's GRBL; only the HAL (pins, PWM, encoders) is ported from CutcutGo. The author tested on one machine only ("early").

Compared (their file -> ours):
- Control: `core/servo.c` -> `hal/motor.c` `servo_axis()` (X/Y only). Theirs: PID with filtered D, velocity feed-forward `Kff`, **acceleration feed-forward `Kaff`**, friction feed-forward `Kfc` (full from 1/16 count per tick), integrator limit with anti-windup, deadband with "let go" after 300 ms, per-motor output limit. Ours: P, I (limit 15 %), velocity feed-forward, `d0` as friction, dead zone with hysteresis 2.5x; no D, no acceleration term.
- Path: `core/planner.c` + `core/interp.c` -> our 16-segment queue in `hal_servo_push`/`hal_servo_tick`. Theirs: 127 blocks, per-axis rate and acceleration limits, corner speed by junction deviation (`$11`, 0.02 mm), backward/forward passes, 200 mm/s carriage. Ours: one acceleration (300 mm/s^2), `SERVO_VMAX` 50 mm/s, corner limit per segment pair.
- Interrupts: encoders priority 7, Timer1 control loop 5, USB 4 (ours: all 1/1 after the withdrawn Build 23). Their tick load is measured (`$D` -> `[LOAD:tick=..%,peak=..%]`, 1.1 % at rest, 5.3 % drawing); ours is unknown (float maths on a core without FPU).
- Encoders: full 16-entry transition table, missed edge applied as two counts in the direction of travel (`$313`), alarm above `$314` invalid edges per second. Ours drops invalid transitions (4 to 40 per job now, about 0.004 mm each on Y).
- Stop/hold: `!` decelerates along the path and lifts the pen, `~` lowers and continues, Ctrl-X stops under control (decel, flush planner, lift both holders, Idle in about 0.2 s); alarm for following error (`$240` 2 mm for 60 ms), `$X` unlocks. Ours: nothing of this is usable (Ctrl-X kills GRBL, `!` stops nothing); cancel is done in the app between commands.
- Position: `MPos` from the encoders (backlash offset removed), `Bf` = free blocks. Ours: `MPos` is `sys_position` and never updated by the drives (checked in `report.c`).
- Tool Z: absolute per holder (`T0`/`T1`), closed loop; pressing = duty limit `$312` (a pen needs about 20 %), a Z-only move down ends when the holder lags and stands still for 8 ms (material met), holders held quietly at hover (`$315`), homing by stall (`$310`, `$311`). Ours: burst drive, "lowering depth" in mm.
- Sensor: `core/i2c.c` (50 kHz, 9-clock bus recovery, clock-stretch timeout 2 ms), `$I2C` scan/read/write, `core/sensrec.c` `$SR=ms,every` records 6 bytes (G, R, B) burst-read plus encoder X/Y every 7 ms, 1024 samples, sent as hex. The mark finding (`scanMark`, `fitMarks`) lives in Vitro Studio, **not in this repo**.
- Settings: `core/nvstore.c`, journal in the last two flash pages (0x1D07E000, CRC32, power-cut safe, written only when all motors are still; a page erase stalls the CPU 22-29 ms). Ours: `eeprom.c` is `#if 0 /* AVR */`, so all `$` settings are RAM only (the app re-sends `$VF` etc.).
- Buttons: debounced 20 ms, `Pn:` field in `?`, enable mask `$330`, invert mask `$331`, power long press `$332`. Pause/Logo polarity is marked "unknown" even by Vitro.
- Diagnostics: `$E`, `$D`, `$OL`, `$TR` (1 kHz recording of error/drive/state per motor, `scope.py` finds buzz tones), `$PINS`, `$SURVEY`, `$PIN`, `$I2C*`.

Our `$SN` against their bus code: same structure (open drain on RA2/RA3, ISL29125 0x44, ID 0x7D, CONFIG1 0x05 = RGB continuous, light RF2 low). Differences: they run 50 kHz (we about 100 kHz), they **burst-read the six data bytes in one transaction** (we read each byte in its own start/stop, 12 transactions per `$SN`; values can tear and the read is slow), they scan the bus and can read raw registers. Their light-on reading in the 10000 lux range was above 20000 on white; our default `$SN=0` (375 lux) will most probably saturate with the light on: **test with `$SN=1`.**

Vitro's own notes that touch our open problems: X wobbles "where it reverses slowly" and they picked Kp 2.2 / Kd 6 by ear with `examples/carriage-damping.gcode`; Kd 11 rang at about 85 Hz; Y buzzed at rest at about 26 Hz (wider deadband). So they have no fix for slow-speed stick-slip of X either, only better tools to see it (`$TR` + `scope.py`). Y backlash measured about 0.2-0.3 mm, X below 0.1 mm (their `testpage.gcode` vernier), compensated per axis (`$140`/`$141`).

Print then cut, as learnt there: 6 mm solid squares at the sheet corners (not crosses: the sensor spot is 2-3 mm), sweep each both ways and average (sensor lag about 12 ms), green channel only, white border around marks (orange/red read dark in green), laser printer margins cut the outer side of marks (use the inner edges), sensor about 23 mm right of the blade (measured by cutting rings around printed discs), fit through four marks for shift/turn/scale. Mat-edge detection is only a plan there, not code.

Prioritised list and decision: see `docs/VITRO_COMPARISON.md`.

## v1.3.0 (build id 26122901, 2026-12-29): first items from the Vitro comparison

User: take over what makes sense and let it be tested. Chosen (all report/diagnostics, low risk, no motion and no interrupt setting): items 1, 2 and 12 of `docs/VITRO_COMPARISON.md` plus the `Pn:` field of item 10.
- `system.c`: `$SN` burst read of registers 0x09..0x0E in one transaction (`sn_reg_read_n`), bus 50 kHz (`SN_HALF_BIT` 480), default range 10000 lux; `$I2C` scan (`sn_probe`, address byte only); `system_enc_sync()` / `system_enc_position()` (origin taken in `gc_sync_position()`); `system_buttons()`; `$LOAD`.
- `report.c`: `|Enc:x,y` and `|Pn:` after `|Mat:`. `gcode.c`: `gc_sync_position()` calls `system_enc_sync()`. `hal/timer.c`: tick cost with `_CP0_GET_COUNT()` in `Timer1Handler`, `timer_take_load()`.
- Sign of the encoder position: a positive GRBL move makes `rel_pos` smaller (the servo drives `-rel_pos` towards positive counts; `$DIRECTION_INVERT_MASK` is 0 in `DEFAULTS_GENERIC`), 94.08 / 233.12 counts per mm.
- Built headless (XC32 4.45, DFP 1.5.259): hex sha256 `8ceb469b33c9f99d3907b457f88a7cc8f1d618f2da577eff41f38f45ddc01e53`, `releases/v1.3.0_build-id-26122901_flash-me.uf2` (628 blocks, sha256 `fad98b2f8bcef1b07876105f0078647dc81a4be5f807dcc8e16c1639a1bd940c`). Disassembly: `Timer1Handler` and `CHANGE_NOTICE_Handler` prologues `ori k1,k1,0x400` (IPL 1) as before; non-default vectors only Timer1, USB_FS, CHANGE_NOTICE.
- To test: see `firmware/RELEASE_NOTES.md` and the test list in the session; record `$I2C`, `$SN` (light off/on, white/black), `?` with `Enc` after `$H` and jogging, `Pn` per button, `$LOAD` idle and right after a job.

## v1.3.0 on the machine (2026-12-29)

Data `studio/logs/serial_20261229_085805.log`. User: tests 1-4 fine (buttons/homing/USB, `$I` = `[FW:1.3.0:26122901]`, `$I2C`, `$SN`, encoder position follows jogging).
- `$I2C` = `[I2C:SCL=1,SDA=1,found=44]`: the ISL29125 answers, bus idle high.
- `$SN` (range 10000 lux): light off, in the room about 160/180/90, covered about 7/7/4. **Light on, white paper: about R 13900-14400, G 16500-17100, B 12800-13300; black marker: about R 1700, G 2000, B 1600.** Green contrast white/black about 8:1, no saturation (max 65535): the range is right for print-then-cut. A reading right after switching the light shows a mix of old and new channels (the sensor converts the three colours one after another, about 100 ms each): wait a moment after `$LIGHT` before reading.
- Sensor confirmed. Not tested yet: `Pn` per button, `$LOAD` (both optional).
- Button test, first try: the app showed "Taste P" all the time and never H or S. Cause in the app, not the firmware: GRBL's own `|Pn:` field (probe pin of the AVR original, always `P` here) comes earlier in the report and the app read that one. The app now reads only the `|Pn:` after `|Enc:`. Button test to repeat.
- `$LOAD` (09:09:53, before the star job): `[LOAD:tick=3,peak=145]` = last tick 0.3 % of 1 ms at rest, highest since power-on 14.5 % (homing, jogging and the servo moves of the session included). Plenty of headroom despite float maths without FPU (Vitro: 1.1 % at rest, 5.3 % drawing). A `$LOAD` right after a job gives the job peak alone.
- Side note from the log: the service card polls `$SN` every 0.5 s also while the machine moves; the firmware answers `error:8` (not idle) then. Harmless, but the app should pause the sensor poll during moves.
- Buttons confirmed after the app fix: pause shows `Pn:H`, logo (C) shows `Pn:S`, nothing without a press. So pause and logo are active high, as read (`hal/button.c`, Vitro).
- `$LOAD` around jobs (`studio/logs/serial_20261229_091443.log`): before the heart `[LOAD:tick=3,peak=203]` (peak since 09:09, star job included), after the heart `[LOAD:tick=3,peak=177]`. **The Timer1 tick takes at most about 18-20 % of 1 ms while drawing, 0.3 % at rest**: no need to move the servo maths to integers for now.
- **v1.3.0 confirmed on the machine.**

## Controllers compared, v1.4.0 with the Vitro PID as `$VM=2` (build id 26122902, 2026-12-29)

User question: is Vitro's control better than ours, and can we switch between them in the app like servo/burst?

Side by side (X; units % drive, counts, ms):

| | ours (`$VM=1`) | Vitro (author's machine) |
|---|---|---|
| P | 0.6 per count | 2.2 per count (Y 1.6) |
| I | 0 | 10 per count*s, limit 20 %, anti-windup |
| D | none | 6 per count/ms, filtered (Y 8.2); 11 rang at 85 Hz |
| velocity FF | 1.69 per count/ms (measured) | 3.61 (Y 2.95), model value never changed on the machine |
| acceleration FF | none | 141.7 per count/ms^2 |
| friction FF | 10 % (`d0`) full as soon as the reference moves | 6 %, full from 1/16 count/ms |
| at rest | dead zone 4 counts, out at 2.5x | deadband 3 counts (Y 8), out at 2x, lets go after 300 ms |
| profile | 16 segments, one acceleration 300 mm/s^2, max 50 mm/s, corners by cos^8 (90 deg = stop) | 127 blocks, per-axis rate and acceleration (X 12000 mm/min, 800 mm/s^2; Y 7500, 500), junction deviation 0.02 mm |

Reading: our feed-forward is identified on the machine and matches Vitro's own measurement (X about 40 % at 200 mm/s = 6 % + 1.8 per count/ms), Vitro's Kff is about twice that and the strong P pulls it back. Our feedback is weak (P 0.6, no D): the slow X axis below about 32 mm/s is mostly driven by d0 + feed-forward, which is where the stick-slip shows. Vitro has 3.7x the P gain, damping (D) and an integrator; that is the part most likely to help, but Vitro itself still reports X wobbling where it reverses slowly. So no clear winner on paper: A/B on the machine.

Speeds: vitro-servo draws up to 200 mm/s on X with 800 mm/s^2; ours is limited to 50 mm/s and 300 mm/s^2 (`SERVO_VMAX`, `SERVO_ACC`) and the GRBL feed clamp 1500..5000 mm/min. Speed is a separate step after the controller comparison.

v1.4.0: `servo_axis_pid()` in `hal/motor.c` (float port of vitro `servo_update()`, holder-only parts left out), selected in `hal_servo_tick()` by `hal_servo_job_enabled == 2`; gains `HAL_PID_X/Y`, `$VK`, `$VM=0|1|2` (idle only, strict). State cleared at every servo start. Hex sha256 `acf072ca36f97f6cea03f3fbb8336756ece075d489c582211a9643a2a158b543`, UF2 sha256 `feca23b4d4a53ed52f9c80dfc2402904ff02e8909733431a8295af6bbfc7c379` (643 blocks). Disassembly: Timer1 and CN handlers `ori k1,k1,0x400` (IPL 1), vectors Timer1, USB_FS, CHANGE_NOTICE only.

Test plan: same drawing (e.g. `pen-test-mixed.svg` or the star), same `$VF`, once with "Servo (eigener Regler)" and once with "Servo (Vitro-Regler)"; listen (note 1-5), photo, `$POS` before/after (Xerr/Yerr), `$LOAD` after. Watch for buzzing at rest and ringing at corners with the Vitro PID; if it rings: lower Kd with `$VK`.

## v1.4.0 A/B test: our controller vs the Vitro PID (2026-12-29)

Data `studio/logs/serial_20261229_093045.log`, same drawing twice, `$VF=1.20`, each started with `$H`. User: drawings identical (no photo), noise note **ours 1, Vitro PID 2-3**.

| | ours (`$VM=1`) | Vitro PID (`$VM=2`) |
|---|---|---|
| `$H` to last line sent | 34.5 s | 32.1 s |
| new invalid X transitions | 0 | 1 |
| new invalid Y transitions | 8 | **114** |
| noise (user, 1 = best) | 1 | 2-3 |

Reading: same speed and same result on paper, but the Vitro PID is louder and makes about 14x more invalid Y encoder transitions. With P 1.6 and D 8.2 on Y the drive changes hard from tick to tick; the Y motor most likely chatters (small back-and-forth around encoder edges), which is both the noise and the extra invalid edges. Their gains were tuned on another machine with their own planner (and their encoder decoder counts a missed edge as two steps instead of dropping it, so their machine hides this). **Decision basis: our controller stays the default.** No reason to tune the Vitro PID further unless a later problem calls for damping; the remaining real advantage of vitro-servo is speed (200 mm/s, 800 mm/s^2), a separate step.

## v1.5.0: speed and acceleration settable (build id 26122903, 2026-12-29)

User: "build the next step, I want to optimise my firmware perfectly". Vitro's real advantage is speed (X 200 mm/s / 800 mm/s^2, Y 125 / 500, 80 % drive); ours was fixed at 50 mm/s / 300 mm/s^2 / 45 %. This build makes the limits run-time settings, nothing else, so they can be raised step by step on the machine.
- `hal/motor.c`: `SERVO_VMAX`/`SERVO_ACC` replaced by `hal_servo_lim` (`vx, vy, ax, ay, umax`); each segment stores its own acceleration `a` = the path acceleration both axes allow (`min(ax/|ux|, ay/|uy|)`), the speed is limited per axis (`v*|ux| <= vx`, `v*|uy| <= vy`); the profile and the backward pass use the segment's `a`; `sv.a` is now only the `$VS` test override (0 = none). `SERVO_UMAX` reads `hal_servo_lim.umax`. The Kaff clamp of the Vitro PID uses the axis accelerations.
- `system.c`: `$VA`, `$VF` range 0.5..8.
- App: `DeviceService.speed_override` replaces the material factor in `apply_speed()` while set (logged), `/api/service/limits*`, `/api/service/speed-override`, card "Geschwindigkeit (Test)".
- Built: hex sha256 `b11c9a258750b543aa99f8af051e3e0869800e387f15d6518fc76e418f9746c4`, UF2 sha256 `3b820546f2fee864f35ad1f1e01d0b691f644b82f93dee258c8544a66e5770e0` (649 blocks). Disassembly: Timer1/CN IPL 1, vectors Timer1, USB_FS, CHANGE_NOTICE.

Test plan (one drawing, e.g. the star, always our controller `$VM=1`; per step: noise note, photo or "same as before", `$POS` before/after, `$LOAD` after, note any `[SERVO:fault=...]`):
1. Defaults, test factor 2 (= 50 mm/s): baseline, must look as before.
2. `$VA` X 100, Y 75, 500, 400, 60 %; factor 4 (100 mm/s).
3. X 150, Y 100, 700, 450, 70 %; factor 6 (150 mm/s).
4. X 200, Y 125, 800, 500, 80 %; factor 8 (200 mm/s) = vitro-servo's values.
Stop at the first step that draws visibly worse, sounds worse than 2-3, raises Xerr/Yerr clearly or ends with a fault; the last good step becomes the new default.

## v1.5.0 speed test (2026-12-29)

Data `studio/logs/serial_20261229_095035.log`, the star, our controller, backend restarted first (the old backend process from 09:30 had kept running and did not know `/api/service/limits`; the app reused it).

| run | `$VA` (vx, vy, ax, ay, umax) | `$VF` | path speed | invalid X / Y transitions in the job | user (1 = like the original) |
|---|---|---|---|---|---|
| 1 | 50, 50, 300, 300, 45 | 2 | 50 mm/s | 0 / 6 | 1-2 |
| 2 | 100, 75, 500, 400, 55 | 4 | 100 mm/s (Y max 75) | 17 / 46 | 2 |
| 3 | 150, 100, 700, 450, 70 | 6 | 150 mm/s (Y max 100) | 5 / **663** | 3, slight loss of quality |
| 4 | not run | | | | |

User: the controller itself copes with every speed (no fault, no alarm); quality drops slightly from run 3 on.

Reading: the quality drop goes with the invalid Y transitions (6 -> 46 -> 663). Each one is a lost encoder edge, so the servo's idea of Y drifts from the real Y: that is a drawing error, not a control problem. Y has 233 counts/mm: at 100 mm/s the edges come every 43 us. The change-notification (encoder) interrupt has the **same priority (1) as Timer1**, whose tick takes up to about 200 us (`$LOAD` peak 18-20 %); during a tick the encoder interrupt waits, and two edges of the same channel in that time lose one. vitro-servo runs the encoder interrupt at priority 7 for exactly this reason ("never late, or edges are lost"). So the next limit is not the controller but the encoder interrupt priority (the Build 23 topic, to be done the careful way), or a shorter tick.

## v1.6.0: encoder interrupt above the servo tick, faster defaults (build id 26122904, 2026-12-29)

User: "no risk no fun", build both: new defaults (run 2) and the encoder priority.

Before changing the priority, every writer and the shared data were checked (rule from Build 23):
- Writers of the CN priority: `EVIC_Initialize` (`IPC8SET`, ORs, runs first in `SYS_Initialize`), `button_init` (`IPC8bits.CNIP =`, exact, runs later in `app.c`), declaration `ipl1SOFT` in `config/cutcutgo/interrupts.c`. No other IPC writer except Timer1 (`IPC1SET 0x5` = priority 1, sub 1), Timer2 (`IPC2SET`) and USB (`IPC7SET`, 4). All three CN places now say 2.
- What the CN handler may now do in the middle of a Timer1 tick: decode encoders (`rel_pos`, `current_steps`, `error_*`, read as single words by the tick), and in the burst drive stop a motor whose `current_steps >= command_steps`. Timer1 starts burst steps (`hal_motor_step`: counters reset before `state = DRIVEN`, then `set_direction`); a stop there needs 8 counted edges first, so it cannot hit a step that is being set up; GPIO writes are LATSET/LATCLR. The servo only drives motors that are IDLE (`hal_servo_can_push`), so the CN handler never touches them. The stall detection (which writes `g_hard_limits` like the CN handler) is not called (`watchdog_callback` commented out in `Timer1Handler`). Critical sections of GRBL (`system_set_exec_*`) disable all interrupts. So no new race found.
- Defaults `hal_servo_lim = {100, 75, 500, 400, 55}`.
- Built: hex sha256 `c29bf266e500096f56e3209af9f22ee312efdb1ba1af76501ac1ff8808894462`, UF2 sha256 `d98688d66ef64068b9fc7d0854d1fa2d1900de0cc4fc8709c25436dd324546d5` (649 blocks). Disassembly as in the release notes.

Test: (1) buttons (all four, mat button loads/ejects), homing, USB, `$I` = `[FW:1.6.0:26122904]`, `$VA` = `[VA:100.0,75.0,500,400,55.0]`; (2) the star with "Normal" (75 mm/s) and "Schnell" (100 mm/s), `$POS` before/after each: expected Yerr per job near 0-10 instead of 46; (3) optional: run 3 again (`$VA` 150, 100, 700, 450, 70, test factor 6) and compare with 663. If the machine hangs or USB fails: flash `v1.5.0_build-id-26122903_flash-me.uf2`.

## v1.6.0 on the machine (2026-12-29)

Data `studio/logs/serial_20261229_101148.log`. Buttons, homing, USB fine, `$I` = `[FW:1.6.0:26122904]`, `$VA` = `[VA:100.0,75.0,500,400,55.0]`: the priority change runs. The star four times (Xerr/Yerr cumulative since power-on, first `$POS` after the first two jobs):

| job | `$VF` | path speed | invalid X / Y in the job |
|---|---|---|---|
| normal + fast together | 3, 4 | 75, 100 mm/s | 0 / 7 (both jobs) |
| slow | 2 | 50 mm/s | 0 / 0 |
| normal | 3 | 75 mm/s | 0 / 6 |

**Encoder losses fixed:** at 100 mm/s now at most 7 instead of 46 (1.5.0), at 50 mm/s none. But the user finds 50 and 75 mm/s "very fast and not so good in quality". So the quality limit at these speeds is not the encoders: it is the dynamics the encoders cannot show (pen holder and pen bouncing at speed, carriage and mat inertia at 500/400 mm/s^2, overshoot at corners), not visible in `$POS`. The 1.5.0 run 1 (50 mm/s but 300 mm/s^2, 45 %) was rated 1-2, the original speed (25-30 mm/s) 1.

## v1.7.0: cleanup release (build id 26122905, 2026-12-29)

User: the heart shows clear steps in the curves at the 1.6.0 speeds (50 and 75 mm/s); back to quality, and make one clean version without open points that has only what is needed (1.6.1 and 1.7 in one step). The steps are taken as a speed effect (user's view; 50 mm/s / 300 mm/s^2 was rated 1-2 in the 1.5.0 test); `$VT`, which could have measured them, is removed with the rest.

Firmware (`firmware/COMMANDS.md` lists what is left):
- `hal_servo_lim` defaults 50, 50, 300, 300, 45.
- Removed: `hal_servo_job_enabled`/`$VM` (stepper.c now always feeds X/Y job blocks to the servo), `HAL_PID_*`, `servo_axis_pid`, `$VK`, `hal_servo_run`/`$VS`, the job log (`hal_servo_joblog`, `sv_log`)/`$VT`, `$IO` with its ADC code, `$I2C` (`sn_probe`, `system_report_i2c`), `$LOAD` (`timer_take_load`, tick timing in `Timer1Handler`; `hal/timer.c/.h` are back to their 1.2.0 state), the `print_uint32_base10(PORTG)` debug print in the status report, GRBL's `REPORT_FIELD_PIN_STATE`.
- Kept although unused: `hal_motor_stall_detection()` and `hal/watchdog.c` (original CutcutGo safety code, not called since `watchdog_callback()` is commented out in `Timer1Handler`). Removing the file would need the MPLAB project files; it may come back with the real job cancel.
- Built: hex sha256 `2bd0f75dbaf56f2f7b0bd93a9e65c783fbf5065c42a2db70717881e3c9052210`, UF2 sha256 `7fa0a65023756c79b526862d83f7a5d5d265c4f71dc99c6e5cde2df488216bca` (603 blocks, 1.6.0: 649). Disassembly: vectors Timer1, USB_FS, CHANGE_NOTICE; prologues IPL 1 / 2 / 4 (`ori k1,k1,0x400/0x800/0x1000`); `EVIC_Initialize` stores 0x800 to IPC8SET; `button_init` inserts 2 into CNIP.
- Releases folder: only `0_official-1.0_ROLLBACK`, `v1.6.0` (fallback) and `v1.7.0`; older files stay in git history.

App:
- Backend: removed `/api/service/limits*`, `/speed-override`, `/servo/mode`, `/test-move`, `/counters`, `/joblog`, `/api/device/io` and their service functions and parsers ($VA, $IO, $POS, $VS, $VT); the job no longer arms `$VT`. `parse_vg` accepts the 1.7.0 form without `VM=`. Job speeds 1.0 / 1.4 / 2.0 from firmware 1.6.0 on. `read_sensor()` asks `?` first and skips the poll while the machine moves (no more `error:8` in the log).
- Backend lifecycle: new `POST /api/shutdown` (closes the serial port, then exits); the Electron main process calls it on close and before it starts a backend, and fails the start if its own backend exits instead of talking to an old one.
- Frontend: service view without "Geschwindigkeit (Test)", the drive switch and "Pins (Diagnose)"; speed hints 25 / 35 / 50 mm/s.
- Tests: 166 backend tests green (removed tests of removed functions; new: sensor poll skipped while moving, `$VG` without `VM=`, speed factors, shutdown endpoint).

Test on the machine: buttons, homing, USB, `$I` = `[FW:1.7.0:26122905]`, `$VA` = `[VA:50.0,50.0,300,300,45.0]`, `?` has no `Pn:P` any more; the heart with Normal (35 mm/s) and Schnell (50 mm/s): curves without steps? Close the app and start it again: the service view must work at once (no old backend).

## 1.7.0 on the machine: "Schnell" lowered to 40 mm/s (2026-12-29)

User: at "Schnell" (50 mm/s) the quality already drops. App only (no new firmware): Langsam / Normal / Schnell = 25 / 35 / 40 mm/s (`$VF` 1.0 / 1.4 / 1.6) from firmware 1.6.0 on. The firmware limit stays 50 mm/s as the ceiling for the terminal (`$VF`, `$VA`).
- Confirmed: the heart with "Schnell" at 40 mm/s looks good (user). Speeds 25 / 35 / 40 mm/s stay.

## Rebranding to Treecut, v1.8.0 (build id 26122906, 2026-12-29)

User: rename the project to Treecut Studio (after Cricut), everything included, with a logo (a tree crown over the T, like Cricut's antennas over its c).
- App: word mark in the top bar, icon for window and task bar, Help > Über Treecut Studio with credits; `.tcproj` project files (`.ccgproj` still open); settings keys `treecut.*` (old `cutcutgo.*` values copied once); light/dark scheme unaffected. Logo sources: `studio/frontend/scripts/brand.mjs`, `brand_raster.py`.
- Python driver package `cutcutgo/` -> `treecut/` (`Cutcutgo.py` -> `Treecut.py`).
- Firmware project `cutcutgo.X` -> `treecut.X`, Harmony config `cutcutgo` -> `treecut`, configurations `treecut` / `treecut_bl`: the build stayed byte-identical (hex sha256 `2bd0f75d...`, v1.7.0) before any branding change.
- v1.8.0: `TREECUT_FW_VERSION`, USB manufacturer "Treecut" and product "Treecut (Cricut Maker 1)" (were Microchip's demo strings). Hex sha256 `d8f03f40c6f3c8cf8420c0dbe46c36b1705451ccbc997bfbc674d41b5a078178`, UF2 `releases/treecut-v1.8.0_build-id-26122906_flash-me.uf2` (603 blocks, sha256 `16ef91d36ee99db840830688f04ffa0addf1a288f7eb3b29a7cc073dbcd002c7`). Interrupt prologues as in 1.7.0.
- Notebook: before pulling, `git restore firmware/cutcutgo.X/nbproject` (MPLAB X's local changes there would block the rename); then open `firmware/treecut.X` in MPLAB X and pick `treecut_bl`. The untracked `nbproject/private` of the old folder can be deleted.
- Not renamed on purpose: the repository folder and the GitHub repository (`cutcutgo-studio`, the owner's choice), the bootloader and its drive name, `LICENSE-cutcutgo-MIT`, upstream links, historical log entries.
- Test: `$I` = `[FW:1.8.0:26122906]`; Windows device manager shows "Treecut (Cricut Maker 1)" (may need re-plugging); app connects as before; one short drawing.

## X travel measured: 345 mm; v1.8.1 (build id 26122907, 2026-12-29)

User: after homing, X jogged to its maximum lands at 345 mm, i.e. home -> end stop = 345 mm.
- Compared with the code: a job reaches at most 292.1 mm with the blade (offset 0) and 330.1 mm with the pen (offset 38 mm + 11.5 in usable width): 15 mm before the stop. The app's jog had no upper X limit (could run into the stop): now 0 .. 343 mm (`X_TRAVEL_MM`, `X_JOG_MAX_MM` in `device_service.py`, test added).
- Firmware `$130` (`DEFAULT_X_MAX_TRAVEL`) was 330 (CutcutGo default), below the pen's 330.1 mm: now 345. It is used only by soft limits (off) and the homing search length (1.5 x); `HOMING_FORCE_SET_ORIGIN` keeps X = 0 after homing.
- Consequence for the mat view: the carriage could reach the whole 12 inch mat (pen: 38 + 304.8 = 342.8 mm < 345). The hatched 0.5 inch strip on the right is Cricut's own usable-width rule (Design Space also cuts at most 11.5 in on a 12 x 12 mat), not a reach limit; whether the edge can be used is untested (the pen would come within 2 mm of the stop).
- Built: hex sha256 `eec2691d7a83a8af977aca9577966459842fab16d51cdd01045a205931491fe2`, UF2 `releases/treecut-v1.8.1_build-id-26122907_flash-me.uf2` (603 blocks, sha256 `060fd296a709e9d9bfb4df9ef4adfae7fb1a3cca65f1303c1886715ec95494fc`). Interrupt prologues as before.
- Test: `$$` shows `$130=345.000`; `$H` works as before; jog X to the right stops at 343 mm.

## Full 12 inch width, move to position, machine buttons (app, 2026-12-29)

User: use the whole 12 inch mat width; the blade at X 343 is right of the mat (inside the housing), which is why the carriage travels that far. Consistent with the offsets: blade (0) is at the mat's right edge at X 304.8, the pen (38 mm left of the blade) at X 342.8.
- Usable width is now computed from the geometry (`usable_width_mm` in `routers/job.py`): min(media width, `X_JOG_MAX_MM` 343 - tool offset) = 304.8 mm for both tools on the 12 x 12 and 12 x 24 mats; the carriage never goes past 343 mm (test). Frontend `CUT_WIDTH_MM` = 343 - 38 = 305, so no hatched strip on these mats any more. Was Cricut's 11.5 inch (292.1 mm).
- Service view, card "Maschine": "Position anfahren (mm)" with X/Y fields, "Anfahren" and "Hier" (take the measured position); backend `POST /api/device/move` (`move_to`): X 0..343, Y +-700 mm (typing errors), tool up, absolute G-code move.
- Machine buttons: instead of "Taste HS" in the header, a row "Tasten an der Maschine" with Power, Matte, Logo (C) and Pause as on the panel; a held button lights up; tooltips say what each does (Logo and Pause: no function yet).
- No firmware change needed (soft limits off; `$130` = 345 since 1.8.1).
- Test: draw a rectangle over the full width with the pen, slowly; jog/move X to 343 and beyond (refused above 343).

## Geometry in one place, offsets in the service view (app, 2026-12-29)

User: show the offsets between the tools, from zero to the mat, and the light sensor's offset in the service view.
- `studio/backend/geometry.py` is now the one place for the geometry: X travel 345 / jog 343 mm, Y move bound, tool offsets (blade 0 / 44 mm, pen 38 / 44 mm: tool over the mat's top-left corner), usable width, colour sensor offset. `routers/job.py` and `device_service.py` import from it. `GET /api/service/geometry` (no connection needed), test in `test_health.py`.
- Colour sensor: about 23 mm right of the blade, i.e. offset X -23 mm (it reaches the mat only from 23 mm on). Source: Vitro-Media-Lab/Cricut-Maker-Servo, measured on their Maker 1 by cutting rings around printed discs (README, "Print then cut"); Y not measured (their simulator assumes 0.6 mm). Marked as not measured on this machine.
- Service view: card "Offsets und Fahrweg" under "Maschine" (read only): blade, pen, sensor X/Y, pen -> blade 38 mm, blade -> sensor ~23 mm, X travel, usable width 304.8 mm.
- To measure the sensor offset here later: draw a small cross with the pen, move the sensor over it with the light on and find the darkest green reading (both directions, as for registration marks).

## v1.8.0 confirmed, v1.8.1 being flashed (2026-12-29)

User: Treecut 1.8.0 runs without problems (connect, homing, drawing). v1.8.1 (`$130` = 345) is being flashed; to check: `$I` = `[FW:1.8.1:26122907]`, `$$` shows `$130=345.000`, `$H` as before.
- Sensor offset (owner, same day): every Maker 1 is built the same, so vitro's X -23 mm is taken as valid (no "not measured" mark); Y = 44 mm like the tools (owner's estimate). `SENSOR_OFFSET_MM = (-23, 44)` in `geometry.py`.
- Correction (owner): the sensor offset is +23, not -23. The sensor sits between blade and pen, and homing zeroes X at the left stop, so a negative position cannot exist. Vitro's code confirms it: it scans at blade X + 24.8 (simulator), i.e. the carriage goes further right, as for the pen. Their "23 mm right of the blade" had been read the wrong way round. Offsets: blade 0, sensor 23, pen 38 (X); all Y 44. The offsets live only in the app (`geometry.py`); the firmware works in machine coordinates and `T0`/`T1` only select the holder's Z motor.

## v1.8.1 confirmed (2026-12-29)

User: Treecut 1.8.1 runs. The app log `studio/logs/serial_20261229_135939.log` shows `[FW:1.8.1:26122907]` on connect (`$$` was not sent, so `$130=345` was not read back from the machine).
