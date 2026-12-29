# The machine: Cricut Maker 1 facts

What is known and measured about the hardware Treecut runs on. Firmware design: [`../firmware/DESIGN.md`](../firmware/DESIGN.md); commands: [`../firmware/COMMANDS.md`](../firmware/COMMANDS.md).

## Board and boot

- Cricut Maker 1 (model CXPL301), main board **ATH-84-112-X3** with a **PIC32MX470F512L** (96 MHz, no FPU). Other boards and models are not supported.
- Bootloader: CutcutGo's UF2 bootloader (cutcutgo-bl v2.0), installed once over the 6-pin debug header with a Microchip SNAP or PICkit 3; this erases Cricut's firmware for good. Application linked at `0x1d010000`, UF2 family `0x4d414b52`.
- Bootloader mode: hold **Power + Pause** while powering on; a USB drive named "CutcutGo" appears, copy the UF2 onto it. Rollback image: `firmware/releases/0_official-1.0_ROLLBACK.uf2` (CutcutGo 1.0).

## Never send

**Ctrl-X (0x18), `!` and `$X`.** A feed hold or soft reset during a job left the machine with a red LED, no response and the pen down until a power cycle. The app's terminal blocks them; the app cancels by stopping to send and lifting the tool.

## Motors and encoders

| | X (tool carriage) | Y (mat) |
|---|---|---|
| Encoder counts per mm | 94.08 | 233.12 |
| Dead band (no motion below) | 9.4 % drive | about 8-9 % drive |
| Speed slope above the dead band | about 0.59 counts/ms per % | about 0.63-0.69 counts/ms per % |
| Lowest reliable continuous speed | about 32 mm/s (about 14-15 % drive) | lower than X; Y moves at 8 % already |
| Time to 90 % speed | 16-37 ms (time constant 13-15 ms) | 14-36 ms |
| Backlash (Vitro-Media-Lab, their machine) | below 0.1 mm | about 0.2-0.3 mm |

- Motor PWM: Timer 2 at 20 kHz, PR2 = 2400. The H-bridge drives while the PWM pin is **low** (slow decay, `in1 = Vcc, in2 = PWM`), so the effective drive is `1 - value/2400`: a **larger value is a weaker drive** (800 = 67 %, 2300 = 4 %). STOP = brake (both inputs high).
- Measured X steady speeds: 16.7 % = 46 mm/s, 25 % = 102 mm/s, 33 % = 152 mm/s, 50 % = 256 mm/s; coast after braking 0.26-2.9 mm depending on speed (time constant about 8 ms). Y: 25 % = 43 mm/s, 50 % = 110 mm/s.
- Below about 32 mm/s X can only move by stick-slip; that is the root of the original rattle and of the slight remaining X judder on steep lines.
- Z (tool holders A and B) uses the same motors and encoders with the burst drive.

## Geometry

All numbers live in `studio/backend/geometry.py` (`GET /api/service/geometry`); the firmware knows none of the offsets.

| | X (mm) | Y (mm) |
|---|---|---|
| Blade, holder **B** (right) over the mat's top-left corner | 0 | 44 |
| Colour sensor, between B and A | 23 | 44 |
| Pen, holder **A** (left) | 38 | 44 |

- X = 0 at the left stop after homing. X travel home -> end stop **345 mm** (measured); the app never goes beyond **343 mm**.
- Usable width per tool = min(mat width, 343 - tool X offset) = 304.8 mm (the full 12 inch) for both tools; the pen reaches the right mat edge at X 342.8.
- Y has no home switch: `$H` makes the current Y position Y = 0. The mat is loaded 10 mm by default; job coordinates are shifted back by the loaded distance (the tool offsets were calibrated without a loaded mat). The app accepts Y moves up to +-700 mm.
- Sensor offset X 23 mm from Vitro-Media-Lab (measured by cutting rings around printed discs; their "23 mm right of the blade" means further right in carriage position). Y 44 mm is an estimate.

## Buttons

| Button | `Pn:` letter | Polarity | Firmware does |
|---|---|---|---|
| Power | O | | long press: tools up, mat out if loaded, off |
| Mat (up/down) | U | | load / unload (shares the state with `$MAT`) |
| Pause | H | active high | nothing yet |
| Logo (C) | S | active high | nothing yet |

## Colour sensor and light

- **ISL29125** RGB light sensor on the carriage, bit-banged I2C: SCL **RA2**, SDA **RA3** (schematic J500 pins 3 and 2), address 0x44, ID 0x7D, CONFIG1 0x05 = RGB continuous. Light under the carriage: **RF2**, low = on. Source: Vitro-Media-Lab/Cricut-Maker-Servo (MIT).
- Readings (range 10000 lux, light on): white paper R 13900-14400, G 16500-17100, B 12800-13300; black marker R 1700, G 2000, B 1600. Green contrast about 8:1, no saturation: fit for print-then-cut registration marks. Light off in the room about 160/180/90, covered about 7/7/4.
- The sensor converts the three colours one after another (about 100 ms each): wait after switching the light before reading.
- Print-then-cut as Vitro does it: 6 mm solid squares at the sheet corners (the sensor spot is 2-3 mm), sweep each both ways and average (sensor lag about 12 ms), green channel only, white border around marks, use the inner edges (laser printer margins), fit four marks for shift/turn/scale.

## Other pins

- Every pin the firmware drives as an output belongs to a motor (RB6, RD0-2, RD5, RF1, RF8, RF12) or a button LED (RB10, RB11, RE4, RF4, RF5, RF13), plus RF2 (sensor light). RG6/RG7 and RG12 are encoder inputs (pressing holder A by hand back-drives its motor and toggles RG12).
- ADC: `CLK_Initialize` disables the ADC module (`PMD1`); it has to be enabled before use. AN0-15 = RB0-15, AN16-19 = RG6-9, AN20 = RE2, AN21 = RE4, AN22-23 = RE5-6, AN24-26 = RD1-3, AN27 = RE7. Nothing analog is in use.
