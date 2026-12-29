# Treecut firmware: design

How the Treecut firmware works and why it is built that way. Commands: [`COMMANDS.md`](COMMANDS.md); what changed per release: [`RELEASE_NOTES.md`](RELEASE_NOTES.md); build and flashing: [`README.md`](README.md); hardware facts (motors, encoders, pins, geometry): [`../docs/MACHINE.md`](../docs/MACHINE.md).

## Starting point

CutcutGo 1.0 (virtualabs, MIT) runs GRBL 1.1h on the PIC32MX470F512L of the Cricut Maker 1. The machine has **DC motors with quadrature encoders**, not steppers. CutcutGo replaced GRBL's step generator by a Bresenham loop that issues one *burst* per GRBL step: drive the motor at a fixed PWM until 8 encoder counts are reached, then brake; X and Y bursts alternate. The planner's acceleration profile is not used.

That works for single-axis moves but rattles loudly on coupled moves, worst when the heavy X carriage is the *minor* axis: it then gets sparse, isolated full-power kicks with a brake after each (measured: noise 5 of 5 on `G01X5Y30`). Neither a higher feed rate nor other burst drive values or smaller sub-bursts fixed the structure of the problem, so Treecut replaced the burst drive for job moves by a position servo.

## Two drives

| Drive | Used for | How |
|---|---|---|
| **Servo** (`hal_servo_*` in `hal/motor.c`) | every X/Y-only planner block of a job (state CYCLE, no Z steps, no homing/jog) | 1 kHz position loop per axis with a common path reference |
| **Burst** (original CutcutGo) | Z (tool holders), homing, jogging, mat moves | 8-count bursts at a fixed PWM, as in CutcutGo 1.0 |

Burst moves wait until the servo queue is empty, so the two never drive a motor at the same time. The servo only drives motors that are IDLE (`hal_servo_can_push`).

### Servo path

- `st_prep_buffer()` (`grbl/stepper.c`) turns consecutive X/Y planner blocks into path segments (`hal_servo_push`): counts = steps x 8, signs from the direction bits, speed = programmed rate / 60 x `$VF`.
- Queue of **16 segments**. The reference runs on continuously across segments (no stop per segment). Junction speed with the previous segment = min(v) x cos(angle)^4, 0 for corners of 90 degrees or more. A backward pass lets each segment brake down to what its successor allows.
- Limits per axis (`hal_servo_lim`, `$VA`): top speed X/Y 50 / 50 mm/s, acceleration 300 / 300 mm/s^2, drive limit 45 %. Each segment gets the path acceleration both axes allow (`min(ax/|ux|, ay/|uy|)`); the speed is limited per axis. Creep speed 2 mm/s while a segment is not finished.
- A planner block is discarded only when the servo has finished it (the last one only after both axes rest in their dead zones), so the machine reports Idle only when it really stands.
- Re-base: at every run start the reference is set to the measured position if they differ by more than 40 counts (`SERVO_RESYNC`; after homing, abort, fault or a burst move).
- Fault: following error above 300 counts stops the servo, drops the queued blocks and prints `[SERVO:fault=2]`.

### Servo controller (per axis, in the Timer1 tick)

```
moving:  u = sign(vref) * (d0 + kff * |vref|) + kp * err + ki * integral(err)     (% drive)
at rest: dead zone with hysteresis: brake while |err| <= dz, drive again when |err| > 2.5 * dz
PWM value = 2400 * (1 - |u| / 100), direction = sign(u), brake below 1 %
```

| | d0 (friction, %) | kff (% per count/ms) | kp (% per count) | ki | dz (counts) |
|---|---|---|---|---|---|
| X | 10.0 | 1.69 | 0.60 | 0 | 4 (0.04 mm) |
| Y | 9.0 | 1.58 | 0.60 | 0 | 8 (0.034 mm) |

- d0 and kff are identified on the machine (dead band and slope of the speed/drive characteristic, see `docs/MACHINE.md`); `$VP` changes them until power-off, `$VG` reads them.
- kp 0.6 was found by ear and on paper: 0.12 and 0.30 judder more (stick-slip), 1.0 is clearly worse.
- The dead zone with hysteresis removed a hum at the end of moves (a limit cycle of `sign(err) * d0` around 2-3 counts). The integrator is cleared in the dead zone. End of a move = both axes in hold for 30 ms (or 500 ms hold timeout).
- Tried and dropped: speed damping (`kd * (vref - vmeas)`, no gain, X worse), time-proportional pulsing below d0 (Y strained, X unchanged), the Vitro-Media-Lab PID (lost the A/B test: louder, 14x more invalid Y encoder edges).

Known remainder: a slight stick-slip of X where it moves slower than about 32 mm/s (steep lines, reversals); much smaller than the original rattle. Vitro-Media-Lab reports the same on their firmware.

## Speeds

The app sends `F10` (25 mm/s path speed) and sets the job speed with `$VF`: Langsam / Normal / Schnell = 1.0 / 1.4 / 1.6 = **25 / 35 / 40 mm/s**. Faster runs work technically (tested up to 150 mm/s, no fault), but quality drops from about 50 mm/s on (steps in curves; pen holder, carriage and mat inertia), so the limits stay at 50 mm/s / 300 mm/s^2 / 45 %. `$VA` can raise them for experiments until power-off.

Speed test of 1.5.0 (encoder interrupt still at priority 1): invalid Y transitions per job 6 / 46 / 663 at 50 / 100 / 150 mm/s; after the priority change (1.6.0): 0 at 50 mm/s, 7 at 100 mm/s.

## Encoders and interrupts

| Interrupt | Priority (IPL) | Does |
|---|---|---|
| Change notification (encoders + buttons) | **2** | decode encoder edges; button handler only reads ports and sets an exec flag |
| Timer1, 1 kHz | 1 | servo tick, burst stepping (`st_execute_next_step` runs inside it) |
| USB | 4 | CDC serial |

- The encoder ISR reads PORTG **once** and compares every enabled encoder (CNENG) with its last decoded state, re-reading until stable (max 8 passes). The original code tested `CNSTATG` and read PORTG per motor; reading PORTG clears the change status of all pins, so when X and Y changed in the same interrupt, Y lost the edge. Burst moves X and Y alternately and never showed it; the servo moves both at once and lost about 722 Y edges per test job, which drew circles 0.3-0.4 mm out of place (found in Build 22/24).
- Flags are cleared with single stores to `IFS1CLR` (the original read-modify-write of IFS1 could drop other flags, e.g. USB).
- An invalid transition (a jump over two states) is dropped and counted; `$POS` shows the cumulative counters `Xerr`/`Yerr`. Normal today: 0-10 per job.
- The encoder interrupt runs above the servo tick (1.6.0) because the tick takes up to about 200 us while drawing (measured 18-20 % of 1 ms with soft float; 0.3 % at rest) and Y edges come every 43 us at 100 mm/s.
- `watchdog_callback()` (stall detection, hard-limit watchdog) is commented out in `Timer1Handler` in CutcutGo already; `hal_motor_stall_detection()` and `hal/watchdog.c` are kept but not called.

### Rules for interrupt changes

Learnt from Build 23, which bricked the application (power LED on, no USB, no homing): `button_init` set `CNIP = 1` while `EVIC_Initialize` OR-ed the new priority into IPC8 with `IPC8SET`, so the real priority became 1 | 6 = 7, which uses the shadow register set, while the handler was declared `ipl6SOFT`. The first encoder interrupt corrupted the CPU state.

1. Find **every** writer of the priority field first (`EVIC_Initialize`, `button_init`, the handler declaration in `config/treecut/interrupts.c`) and set it consistently in all of them; write a field with CLR then SET or the bits struct, never OR on top.
2. Declare the handler with the same level (`iplNSOFT`; level 7 needs SRS).
3. Before handing out a build, check in the disassembly (`xc32-objdump`): handler prologues `ori k1,k1,0x400 / 0x800 / 0x1000` for IPL 1 / 2 / 4, the value stored to `IPC8SET`, and that only the vectors Timer1, USB_FS and CHANGE_NOTICE are non-default.
4. Check what the higher-priority handler may do in the middle of the lower one (shared variables read as single words, GPIO via LATSET/LATCLR, GRBL critical sections disable all interrupts).

The bootloader is never touched by a firmware build; a broken application is recovered by flashing a working UF2 in bootloader mode.

## Mat

One mat state for the mat button, the app (`$MAT`) and power-off (`sys.mat_loaded`, `mat_feed_mm`):
- Load = feed in by the load distance (default 10 mm, `MAT_LOAD_DEFAULT_MM`; `$MAT=<mm>` sets it until power-off), unload = back by what was fed plus the G-code Y position.
- Power-off (long press) lifts the tools and ejects a loaded mat; the eject distance is taken before the shutdown homing resets Y. Waiting for the end of a move uses `st_block_active()` (planner block still running), not the motor state, which is IDLE between burst steps.
- `?` reports `Mat:<0/1>,<mm>` and the state `Run` during mat moves, warm-up and shutdown, so the app follows a button press within one poll.

## Position

- GRBL's `sys_position` is never updated by the drives (only by homing), so `MPos` in `?` is meaningless. `Enc:x,y` reports the live encoder position in mm since the last sync (power-on, `$H`, mat move; `gc_sync_position()` calls `system_enc_sync()`). A positive G-code move makes `rel_pos` smaller.
- `$H` homes Z and X; X = 0 at the left stop (`HOMING_FORCE_SET_ORIGIN`), and the current Y becomes Y = 0 (Y has no home switch; the mat axis is endless).
- `$130` (X max travel) = 345 mm, measured; soft limits are off, so it only sets the homing search length (1.5 x).
- Tool offsets live only in the app (`studio/backend/geometry.py`); the firmware works in machine coordinates, `T0`/`T1` only select the holder's Z motor.

## Colour sensor

ISL29125 RGB sensor on a bit-banged I2C bus (SCL RA2, SDA RA3, address 0x44), light under the carriage on RF2 (low = on). `$SN` reads the six data bytes in one burst at 50 kHz, range 10000 lux by default; polled from the main loop, only in Idle (`error:8` otherwise). Pins found by Vitro-Media-Lab (MIT); see `docs/MACHINE.md` for readings.

## Settings

`eeprom.c` is disabled (`#if 0`, AVR code), so all `$` settings live in RAM until power-off. The app re-sends what it needs (`$VF` before every job). Storing settings in flash (journal in the last two pages, as Vitro does) is on the roadmap.

## Versions and releases

- Version X.Y.Z in `TREECUT_FW_VERSION`, build id yymmddNN in `GRBL_VERSION_BUILD` (`grbl/grbl/grbl.h`; same length as GRBL's original date so nothing shifts). `$I` answers `[VER:1.1h.<build>:]` and `[FW:X.Y.Z:<build>]`; the app shows X.Y.Z.
- USB: manufacturer "Treecut", product "Treecut (Cricut Maker 1)", VID 0x04D8 / PID 0x000A as CutcutGo.
- Release steps: change the code, bump version and build id, build headless (`tools/build.py`, `-Werror -Wall`), check the disassembly if interrupt code or priorities could be affected, convert to `releases/treecut-vX.Y.Z_build-id-<id>_flash-me.uf2`, write the entry in `RELEASE_NOTES.md` (hex and UF2 sha256, what to test), test on the machine, then mark it confirmed. `releases/` keeps the current release, its predecessor and the CutcutGo rollback image.

## Testing on the machine

- Always first: buttons, homing, USB connect, `$I`.
- Geometry: `examples/test-patterns/circle-in-square.svg` (circle must touch the square at all four sides and close) and `pen-lines-mixed-directions.svg`; `$POS` before and after (`Xerr`/`Yerr` per job).
- Noise is rated by ear, 1 (sounds like a healthy axis) to 5 (rattling). Single ratings scatter by about +-2: repeat and compare medians. Raw-terminal moves for listening (tool up, no material, start each at X0 Y0 with single-axis moves): `G01X100F5000` (X alone), `G01Y30F1500` (Y alone), `G01X100Y5F1500`, `G01X100Y30F1500`, `G01X5Y30F1500` (X minor, the original problem case).
- Motor changes can drive the carriage into its end stops: tool raised, no material, hand near the power button, short moves first.
