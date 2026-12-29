# Roadmap

Open work, roughly in the order it would make sense.

State at the end of 2026 (2026-12-29): firmware **Treecut 1.8.1** confirmed on the machine; app with Python 3.13, Windows 11 portable build (`npm run dist:win`); repository renamed to `Sz480/treecut` (was `cutcutgo-studio`), firmware and app stay together in it.

## Firmware

| Item | Why | Notes |
|---|---|---|
| **Real job cancel and pause** (candidate 1.9) | Cancel today lets the queued segments run out | own commands, not Ctrl-X or `!`: stop the servo along a ramp, flush planner and servo queue, lift the tools, report Idle. `hal_servo_abort` exists. Pause button (`Pn:H`) could hold/resume the same way. |
| Logo button starts a prepared job | physical start | only with a confirmation in the app; `Pn:S` is already reported |
| Settings in flash | `$VF`, gains, `$MAT` distance are lost at power-off (the app re-sends today) | journal in the last two flash pages, written only when all motors stand (a page erase stalls the CPU 22-29 ms) |
| X stick-slip below about 32 mm/s | slight judder on steep lines and reversals | first make it measurable (1 kHz recording of error and drive per axis, as Vitro's `$TR` + `scope.py`), then try acceleration feed-forward or a filtered D term |
| Backlash compensation | Y 0.2-0.3 mm on Vitro's machine | measure first with a vernier test page |
| Encoder decoder | invalid transitions are dropped (0-10 per job) | count a missed edge as two steps in the direction of travel, as Vitro does |

Not planned: Vitro's interrupt priorities 7/5/4 (Build 23 lesson; 1.6.0 already solved the edge losses), replacing our core with vitro-servo, a closed-loop Z drive (large rewrite).

## App

| Item | Notes |
|---|---|
| Guided job dialog | mat preview, material and tool, load mat, start, progress (lines done, time left), clear cancel message |
| Warning on unsaved changes | when closing the window or opening another project |
| Weld / union of overlapping outline letters | connected script fonts (Autography) are cut with their overlaps today |
| Text on a path | |
| Path order and travel optimisation, duplicate-line removal | |
| Drag-knife compensation for the blade | |
| Image trace improvements | preview, threshold, smoothing, offset/contour |
| Pen depth test page | dashes at stepped lowering depths |
| Log viewer filter in the service view | sent / received / `[...]` lines |

## Parked

- **Print-then-cut**: the colour sensor is confirmed fit for it (green channel white about 16500, black about 2000 with the light). Needs a firmware recording command (sensor against encoder X/Y while sweeping) and the mark finding and fit in the app; method in `MACHINE.md`. The sensor X offset (23 mm) could be measured on this machine by drawing a small cross and finding the darkest green reading in both directions.
- Mat edge detection on load (sensor).
