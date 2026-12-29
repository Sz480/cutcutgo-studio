#!/usr/bin/env python3
"""Helpers for building and checking Treecut firmware images for the CutcutGo bootloader (stdlib only).

  uf2tool.py info    FILE.uf2
  uf2tool.py compare A.uf2 B.uf2
  uf2tool.py hex2uf2 IN.hex OUT.uf2

hex2uf2 mirrors the upstream CI pipeline: `objcopy -I ihex -O binary` (gaps
filled with 0x00) followed by `uf2conv.py -c -f 0x4d414b52 -b 0x1d010000`.
The UF2 itself is written by the unmodified upstream uf2conv.py in this folder.

Only the *bootloader* variant (build configuration `treecut_bl`, linked at
0x1d010000) may be converted and copied to the "CutcutGo" drive. The standalone
hex is for a hardware programmer and would overwrite the bootloader.
"""
from __future__ import annotations

import argparse
import os
import struct
import subprocess
import sys
import tempfile

FAMILY_ID = 0x4D414B52
APP_BASE_ADDR = 0x1D010000
UF2_MAGIC0, UF2_MAGIC1, UF2_MAGIC_END = 0x0A324655, 0x9E5D5157, 0x0AB16F30
HERE = os.path.dirname(os.path.abspath(__file__))


class ImageError(ValueError):
    pass


# ── Intel HEX ────────────────────────────────────────────────────────────────

def parse_hex(text: str) -> dict[int, int]:
    """Return {address: byte} from Intel HEX text, verifying every checksum."""
    image: dict[int, int] = {}
    upper = 0
    seen_eof = False
    for lineno, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if seen_eof:
            raise ImageError(f"line {lineno}: data after end-of-file record")
        if not line.startswith(":"):
            raise ImageError(f"line {lineno}: not an Intel HEX record")
        try:
            rec = bytes.fromhex(line[1:])
        except ValueError:
            raise ImageError(f"line {lineno}: invalid hex digits") from None
        if len(rec) < 5 or len(rec) != rec[0] + 5:
            raise ImageError(f"line {lineno}: wrong record length")
        if sum(rec) & 0xFF:
            raise ImageError(f"line {lineno}: checksum mismatch")
        count, addr, rtype = rec[0], (rec[1] << 8) | rec[2], rec[3]
        data = rec[4:4 + count]
        if rtype == 0x00:
            for i, b in enumerate(data):
                image[upper + addr + i] = b
        elif rtype == 0x01:
            seen_eof = True
        elif rtype == 0x02:
            upper = ((data[0] << 8) | data[1]) << 4
        elif rtype == 0x04:
            upper = ((data[0] << 8) | data[1]) << 16
        elif rtype in (0x03, 0x05):
            pass                                   # start address: irrelevant here
        else:
            raise ImageError(f"line {lineno}: unsupported record type {rtype:#x}")
    if not seen_eof:
        raise ImageError("missing end-of-file record")
    if not image:
        raise ImageError("hex file contains no data")
    return image


def image_to_bin(image: dict[int, int]) -> tuple[int, bytes]:
    """Flatten like `objcopy -O binary`: from the lowest address, gaps = 0x00."""
    lo, hi = min(image), max(image)
    buf = bytearray(hi - lo + 1)
    for a, b in image.items():
        buf[a - lo] = b
    return lo, bytes(buf)


# ── UF2 ──────────────────────────────────────────────────────────────────────

def read_uf2(data: bytes) -> tuple[dict[int, bytes], set[int]]:
    """Return ({address: payload}, family ids); validates every block."""
    if len(data) % 512:
        raise ImageError("size is not a multiple of 512")
    blocks: dict[int, bytes] = {}
    families: set[int] = set()
    total = len(data) // 512
    for n in range(total):
        b = data[n * 512:(n + 1) * 512]
        m0, m1, _flags, addr, size, num, tot, fid = struct.unpack("<8I", b[:32])
        (end,) = struct.unpack("<I", b[508:512])
        if (m0, m1, end) != (UF2_MAGIC0, UF2_MAGIC1, UF2_MAGIC_END):
            raise ImageError(f"block {n}: bad magic")
        if size > 476:
            raise ImageError(f"block {n}: payload size {size} too large")
        if num != n or tot != total:
            raise ImageError(f"block {n}: numbering {num}/{tot} is inconsistent")
        blocks[addr] = b[32:32 + size]
        families.add(fid)
    return blocks, families


def uf2_payload(blocks: dict[int, bytes]) -> tuple[int, bytes]:
    addrs = sorted(blocks)
    lo = addrs[0]
    end = addrs[-1] + len(blocks[addrs[-1]])
    buf = bytearray(end - lo)
    for a in addrs:
        buf[a - lo:a - lo + len(blocks[a])] = blocks[a]
    return lo, bytes(buf)


def diff_ranges(a: bytes, b: bytes) -> list[tuple[int, int]]:
    """Contiguous (offset, length) ranges where a and b differ (to min length)."""
    out: list[tuple[int, int]] = []
    n = min(len(a), len(b))
    i = 0
    while i < n:
        if a[i] != b[i]:
            j = i
            while j < n and a[j] != b[j]:
                j += 1
            out.append((i, j - i))
            i = j
        else:
            i += 1
    return out


# ── commands ─────────────────────────────────────────────────────────────────

def cmd_info(path: str) -> int:
    blocks, fams = read_uf2(open(path, "rb").read())
    lo, payload = uf2_payload(blocks)
    print(f"{path}")
    print(f"  blocks      : {len(blocks)}")
    print(f"  family id   : {', '.join(f'{f:#010x}' for f in sorted(fams))}"
          f"{'' if fams == {FAMILY_ID} else '   <-- NOT the CutcutGo family'}")
    print(f"  address     : {lo:#010x} .. {lo + len(payload):#010x} ({len(payload)} bytes)")
    if lo != APP_BASE_ADDR:
        print(f"  WARNING: expected base {APP_BASE_ADDR:#010x} (bootloader application)")
    return 0


def cmd_compare(path_a: str, path_b: str) -> int:
    la, pa = uf2_payload(read_uf2(open(path_a, "rb").read())[0])
    lb, pb = uf2_payload(read_uf2(open(path_b, "rb").read())[0])
    print(f"A {path_a}: {la:#010x}, {len(pa)} bytes")
    print(f"B {path_b}: {lb:#010x}, {len(pb)} bytes")
    if la != lb:
        print("DIFFERENT base address")
        return 1
    ranges = diff_ranges(pa, pb)
    if not ranges and len(pa) == len(pb):
        print("IDENTICAL payload")
        return 0
    differing = sum(n for _, n in ranges)
    print(f"DIFFERENT: {differing} differing bytes in {len(ranges)} range(s)"
          f"{'' if len(pa) == len(pb) else f', length differs ({len(pa)} vs {len(pb)})'}")
    for off, n in ranges[:10]:
        print(f"  offset {off:#08x} (+{la:#x} = {la + off:#010x}) length {n}")
    if len(ranges) > 10:
        print(f"  ... {len(ranges) - 10} more")
    return 1


def cmd_hex2uf2(hex_path: str, out_path: str) -> int:
    # uf2conv.py runs with its own folder as cwd, so a relative output path
    # would end up (or fail) in the wrong place.
    out_path = os.path.abspath(out_path)
    with open(hex_path, "r", encoding="ascii", errors="strict") as fh:
        lo, blob = image_to_bin(parse_hex(fh.read()))
    if lo != APP_BASE_ADDR:
        print(f"refusing: image starts at {lo:#010x}, the bootloader application must "
              f"start at {APP_BASE_ADDR:#010x}.\nIs this the 'treecut_bl' configuration "
              "(not the standalone one)?", file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory() as tmp:
        bin_path = os.path.join(tmp, "app.bin")
        with open(bin_path, "wb") as fh:
            fh.write(blob)
        subprocess.run(
            [sys.executable, os.path.join(HERE, "uf2conv.py"), "-c",
             "-f", hex(FAMILY_ID), "-b", hex(APP_BASE_ADDR), "-o", out_path, bin_path],
            check=True, cwd=HERE,
        )
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")
    return cmd_info(out_path)


def main(argv: list[str]) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("info").add_argument("uf2")
    c = sub.add_parser("compare")
    c.add_argument("a")
    c.add_argument("b")
    h = sub.add_parser("hex2uf2")
    h.add_argument("hex")
    h.add_argument("out")
    args = p.parse_args(argv)
    try:
        if args.cmd == "info":
            return cmd_info(args.uf2)
        if args.cmd == "compare":
            return cmd_compare(args.a, args.b)
        return cmd_hex2uf2(args.hex, args.out)
    except (ImageError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
