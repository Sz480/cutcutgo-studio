# Vitro-Media-Lab/Cricut-Maker-Servo: what is worth taking (2026-12-29)

Details of the comparison: `firmware/DEVLOG.md`, section "Vitro-Media-Lab/Cricut-Maker-Servo compared with our firmware". Upstream is at `6104ab9` (0.1.7), unchanged since the first review. Code taken from there is MIT: keep the origin in the source comment and in the release notes.

Result (2026-12-29, firmware 1.7.0): taken over and kept: sensor burst read at 50 kHz, live encoder position, buttons in the status, encoder interrupt above the control tick. Tried and removed again: the Vitro PID (lost the A/B test), `$I2C`, `$LOAD` (served their purpose). Higher speeds were tested and dropped for quality. Still open from this list: real abort (5), backlash (8), settings in flash (9), logo button (10), pen depth test page (11); print-then-cut (3, 4) parked.

Earlier status: user decision 2026-12-29 "take over what makes sense": **items 1, 2, 12 and the `Pn:` part of 10 are in firmware 1.3.0** (to be tested). Next candidates: 3 (`$SR`), 6, 5. Effort = firmware work plus machine tests.

| # | Item | Gain | Effort | Risk | Verdict |
|---|---|---|---|---|---|
| 1 | `$SN` first test with `$SN=1`; then burst read of the six data bytes, optional 50 kHz, `$I2C` scan/read | `$SN` quick and untorn, diagnosis when it says `nak` | small | low (polled main loop, no interrupt) | do first |
| 2 | Live `MPos` from the encoders (also `Bf`) | live position in the app, base for 3 and 4 | small | low (report only) | do |
| 3 | `$SR` recording (sensor against encoder X/Y) | base for print-then-cut | small after 1 and 2 | low | do after 1 and 2 |
| 4 | Print-then-cut in the app: marks, both-way sweep, green, fit | big new function | app work, large | low for the machine | **parked as a possible optimisation (user, 2026-12-29)**; the sensor is confirmed fit for it (green white ~16500 / black ~2000 with the light) |
| 5 | Real abort and pause: own commands (not Ctrl-X, not `!`) that stop the servo along a ramp, flush the planner, lift the tool | cancel without run-out | medium | medium (queue/state, `hal_servo_abort` exists) | wanted, own step |
| 6 | `$TR`-like 1 kHz recording + their `scope.py` (tone peaks) | makes the X stick-slip visible and measurable | medium | low | before touching the controller |
| 7 | **In 1.4.0 as switchable `$VM=2` (Vitro PID), A/B test pending.** Controller: acceleration feed-forward, filtered D, soft friction feed-forward; test pages A-G as `carriage-damping.gcode` | maybe smoother X, corners | medium, tuning by ear | medium (can ring, 85 Hz seen there) | only after 6; no sure fix, Vitro has none either |
| 8 | Backlash compensation per axis (`$140`/`$141`); measure first with `examples/testpage.gcode` | lines that close, reversals | small after measuring | low | measure first, then decide |
| 9 | Settings in flash (journal, two pages) | `$VF`, gains survive power-off | medium | medium (flash erase stalls the CPU, address range, bootloader) | later; the app re-sends today |
| 10 | Buttons: report `Pn:` in `?`, then Logo = job start with confirmation in the app | physical start | small | low | after the app dialog exists |
| 11 | App only: pen depth test page (dashes at stepped depths) | finds pen depth without guessing | small | none | do any time |
| 12 | Tick load measurement (`[LOAD:...]`) | tells whether float maths in the tick is a problem | small | low | with 6 |
| 13 | Z closed loop with press limit, contact detection, quiet holders | constant pressure, quiet | large (rewrite of the tool drive) | high | not now |
| 14 | Interrupt priorities 7/5/4 | fewer invalid Y edges (4 per job today) | small | high (Build 23 was withdrawn) | do not |
| 15 | Whole Vitro core instead of ours | everything above at once | very large (own mat/power-off logic, bring-up, tuning) | high (one machine tested) | not recommended |
