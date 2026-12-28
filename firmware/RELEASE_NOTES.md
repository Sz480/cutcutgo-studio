# Firmware release notes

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
