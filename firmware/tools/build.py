#!/usr/bin/env python3
"""Headless build of the CutCutGo firmware (configuration `cutcutgo_bl`).

Replays the exact compiler and linker command lines that MPLAB X issues for the
production build (taken from a real MPLAB X build log), without the IDE and
without its generated makefiles, so the working tree stays clean:

  python firmware/tools/build.py --xc32 "C:/Program Files/Microchip/xc32/v4.45" \\
      --dfp "C:/Program Files/Microchip/MPLABX/v6.35/packs/Microchip/PIC32MX_DFP/1.5.259"

Output goes to firmware/build/ (git-ignored): .elf .hex .map and the objects.
The result for the same compiler and the same DFP must be byte-identical to an
MPLAB X build; `uf2tool.py hex2uf2` turns the hex into the file for flashing.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.normpath(os.path.join(HERE, "..", "cutcutgo.X"))
DEFAULT_OUT = os.path.normpath(os.path.join(HERE, "..", "build"))

PROCESSOR = "32MX470F512L"
LINKER_SCRIPT = "src/config/cutcutgo/p32MX470F512H.bl.ld"

# Link order matters for the binary layout: it is the order MPLAB X uses.
SOURCES = [
    "src/config/cutcutgo/bsp/bsp",
    "src/config/cutcutgo/driver/usb/usbfs/src/drv_usbfs",
    "src/config/cutcutgo/driver/usb/usbfs/src/drv_usbfs_device",
    "src/config/cutcutgo/peripheral/clk/plib_clk",
    "src/config/cutcutgo/peripheral/evic/plib_evic",
    "src/config/cutcutgo/peripheral/gpio/plib_gpio",
    "src/config/cutcutgo/stdio/xc32_monitor",
    "src/config/cutcutgo/system/int/src/sys_int",
    "src/config/cutcutgo/usb/src/usb_device",
    "src/config/cutcutgo/usb/src/usb_device_cdc",
    "src/config/cutcutgo/usb/src/usb_device_cdc_acm",
    "src/config/cutcutgo/initialization",
    "src/config/cutcutgo/interrupts",
    "src/config/cutcutgo/exceptions",
    "src/config/cutcutgo/usb_device_init_data",
    "src/config/cutcutgo/tasks",
    "src/grbl/grbl/settings",
    "src/grbl/grbl/gcode",
    "src/grbl/grbl/coolant_control",
    "src/grbl/grbl/jog",
    "src/grbl/grbl/print",
    "src/grbl/grbl/motion_control",
    "src/grbl/grbl/protocol",
    "src/grbl/grbl/spindle_control",
    "src/grbl/grbl/serial",
    "src/grbl/grbl/planner",
    "src/grbl/grbl/system",
    "src/grbl/grbl/stepper",
    "src/grbl/grbl/nuts_bolts",
    "src/grbl/grbl/main",
    "src/grbl/grbl/report",
    "src/grbl/grbl/eeprom",
    "src/grbl/grbl/limits",
    "src/grbl/grbl/probe",
    "src/hal/motor",
    "src/hal/timer",
    "src/hal/led",
    "src/hal/watchdog",
    "src/hal/button",
    "src/main",
    "src/app",
    "src/reset",
]

COMPILE_FLAGS = [
    "-g", "-x", "c", "-c", f"-mprocessor={PROCESSOR}",
    "-ffunction-sections", "-fno-common",
    "-Isrc", "-Isrc/config/cutcutgo",
    "-Werror", "-Wall",
]
DEFINE_AND_WARN_FLAGS = [
    "-DXPRJ_cutcutgo_bl=cutcutgo_bl",
    "-Wundef", "-Wshadow", "-Wpointer-arith", "-Wbad-function-cast",
    "-Wwrite-strings", "-Waggregate-return", "-Wstrict-prototypes",
    "-Wno-deprecated-declarations", "-Wredundant-decls", "-Wnested-externs",
    "-Wlong-long", "-Wunreachable-code", "-Wmissing-noreturn",
    "-DBOOTLOADER_MODE",
]


def tool(xc32_root: str, name: str) -> str:
    exe = os.path.join(xc32_root, "bin", name + (".exe" if os.name == "nt" else ""))
    if not os.path.exists(exe):
        raise FileNotFoundError(f"{exe} not found: --xc32 must be the XC32 root, e.g. .../xc32/v4.45")
    return exe


def object_path(out: str, src: str) -> str:
    return os.path.join(out, "obj", src + ".o")


def compile_cmd(gcc: str, dfp: str, out: str, src: str) -> list[str]:
    return ([gcc] + COMPILE_FLAGS + ["-o", object_path(out, src), src + ".c"]
            + DEFINE_AND_WARN_FLAGS + [f"-mdfp={dfp}"])


def link_cmd(gcc: str, dfp: str, out: str) -> list[str]:
    elf = os.path.join(out, "cutcutgo.X.production.elf")
    mapf = os.path.join(out, "cutcutgo.X.production.map")
    mem = os.path.join(out, "memoryfile.xml")
    return ([gcc, f"-mprocessor={PROCESSOR}", "-o", elf]
            + [object_path(out, s) for s in SOURCES]
            + ["-DXPRJ_cutcutgo_bl=cutcutgo_bl",
               f"-Wl,--defsym=__MPLAB_BUILD=1,--script={LINKER_SCRIPT},"
               f"--defsym=_min_heap_size=512,--gc-sections,--no-code-in-dinit,"
               f"--no-dinit-in-serial-mem,-Map={mapf},--memorysummary,{mem}",
               f"-mdfp={dfp}"])


def run(cmd: list[str], cwd: str) -> tuple[int, str]:
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    return p.returncode, (p.stdout + p.stderr).strip()


def build(xc32_root: str, dfp: str, out: str, jobs: int) -> int:
    gcc = tool(xc32_root, "xc32-gcc")
    bin2hex = tool(xc32_root, "xc32-bin2hex")
    if not os.path.isdir(dfp):
        print(f"DFP folder not found: {dfp}", file=sys.stderr)
        return 2
    missing = [s for s in SOURCES if not os.path.exists(os.path.join(PROJECT, s + ".c"))]
    if missing:
        print("source files missing:", *missing, sep="\n  ", file=sys.stderr)
        return 2
    os.makedirs(out, exist_ok=True)
    for s in SOURCES:
        os.makedirs(os.path.dirname(object_path(out, s)), exist_ok=True)

    def compile_one(src: str) -> tuple[str, int, str]:
        rc, text = run(compile_cmd(gcc, dfp, out, src), PROJECT)
        return src, rc, text

    failed = False
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        for src, rc, text in pool.map(compile_one, SOURCES):
            if rc:
                failed = True
                print(f"FAILED {src}.c\n{text}", file=sys.stderr)
            elif text:
                print(f"warnings in {src}.c:\n{text}")
    if failed:
        print("BUILD FAILED (compile)", file=sys.stderr)
        return 1

    rc, text = run(link_cmd(gcc, dfp, out), PROJECT)
    if rc:
        print(f"{text}\nBUILD FAILED (link)", file=sys.stderr)
        return 1
    elf = os.path.join(out, "cutcutgo.X.production.elf")
    rc, text2 = run([bin2hex, elf], PROJECT)
    if rc:
        print(f"{text2}\nBUILD FAILED (bin2hex)", file=sys.stderr)
        return 1

    hex_path = os.path.join(out, "cutcutgo.X.production.hex")
    with open(hex_path, "rb") as fh:
        digest = hashlib.sha256(fh.read()).hexdigest()
    print("BUILD SUCCESSFUL")
    print(f"  hex    : {hex_path}")
    print(f"  sha256 : {digest}")
    return 0


def main(argv: list[str]) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--xc32", required=True, help="XC32 root folder, e.g. C:/Program Files/Microchip/xc32/v4.45")
    p.add_argument("--dfp", required=True, help="PIC32MX_DFP folder, e.g. .../packs/Microchip/PIC32MX_DFP/1.5.259")
    p.add_argument("--out", default=DEFAULT_OUT, help="output folder (default firmware/build)")
    p.add_argument("--jobs", type=int, default=os.cpu_count() or 4)
    a = p.parse_args(argv)
    try:
        # The XC32 driver wants forward slashes in -mdfp (as MPLAB X passes them).
        return build(a.xc32, os.path.abspath(a.dfp).replace("\\", "/"), os.path.abspath(a.out), a.jobs)
    except FileNotFoundError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
