"""Tests for uf2tool.py. Run: python -m unittest discover -s firmware/tools"""
import io
import os
import tempfile
import unittest
from contextlib import redirect_stdout, redirect_stderr

import uf2tool as t

def wtext(path, text):
    with open(path, "w", encoding="ascii", newline="\n") as fh:
        fh.write(text)


def rbytes(path):
    with open(path, "rb") as fh:
        return fh.read()


HERE = os.path.dirname(os.path.abspath(__file__))
OFFICIAL = os.path.join(HERE, "..", "backup", "Cutcutgo_maker1_bootloader_app.uf2")


def hex_record(addr, rtype, data=b""):
    body = bytes([len(data), (addr >> 8) & 0xFF, addr & 0xFF, rtype]) + data
    return ":" + (body + bytes([(-sum(body)) & 0xFF])).hex().upper()


def make_hex(base, blob, per_line=16):
    lines, cur_upper = [], None
    for off in range(0, len(blob), per_line):
        a = base + off
        if a >> 16 != cur_upper:
            cur_upper = a >> 16
            lines.append(hex_record(0, 0x04, bytes([cur_upper >> 8, cur_upper & 0xFF])))
        lines.append(hex_record(a & 0xFFFF, 0x00, blob[off:off + per_line]))
    lines.append(hex_record(0, 0x01))
    return "\n".join(lines) + "\n"


def run(func, *args):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        rc = func(*args)
    return rc, out.getvalue(), err.getvalue()


class ParseHex(unittest.TestCase):
    def test_data_and_extended_linear_address(self):
        text = make_hex(0x1D010000, bytes(range(40)))
        img = t.parse_hex(text)
        self.assertEqual(min(img), 0x1D010000)
        self.assertEqual(img[0x1D010000 + 39], 39)

    def test_rejects_bad_checksum(self):
        bad = hex_record(0, 0x00, b"\x01\x02")[:-2] + "00"
        with self.assertRaisesRegex(t.ImageError, "checksum"):
            t.parse_hex(bad + "\n" + hex_record(0, 1))

    def test_rejects_missing_eof_and_data_after_eof_and_garbage(self):
        with self.assertRaisesRegex(t.ImageError, "end-of-file"):
            t.parse_hex(hex_record(0, 0x00, b"\x01") + "\n")
        with self.assertRaisesRegex(t.ImageError, "after end"):
            t.parse_hex(hex_record(0, 1) + "\n" + hex_record(0, 0, b"\x01") + "\n")
        with self.assertRaisesRegex(t.ImageError, "Intel HEX"):
            t.parse_hex("hello\n")

    def test_flattening_fills_gaps_with_zero_like_objcopy(self):
        img = {0x100: 0xAA, 0x104: 0xBB}
        lo, blob = t.image_to_bin(img)
        self.assertEqual((lo, blob), (0x100, b"\xAA\x00\x00\x00\xBB"))


class Uf2(unittest.TestCase):
    def convert(self, base, blob):
        with tempfile.TemporaryDirectory() as tmp:
            hx, out = os.path.join(tmp, "a.hex"), os.path.join(tmp, "a.uf2")
            wtext(hx, make_hex(base, blob))
            rc, so, se = run(t.cmd_hex2uf2, hx, out)
            data = rbytes(out) if os.path.exists(out) else None
        return rc, data, se

    def test_hex2uf2_creates_valid_blocks_in_the_cutcutgo_family(self):
        blob = bytes((i * 7) & 0xFF for i in range(1000))
        rc, data, _ = self.convert(t.APP_BASE_ADDR, blob)
        self.assertEqual(rc, 0)
        blocks, fams = t.read_uf2(data)
        self.assertEqual(fams, {t.FAMILY_ID})
        lo, payload = t.uf2_payload(blocks)
        self.assertEqual(lo, t.APP_BASE_ADDR)
        self.assertEqual(payload[:1000], blob)

    def test_hex2uf2_accepts_relative_paths_for_input_and_output(self):
        """Regression: a relative output path was resolved against tools/ and failed."""
        with tempfile.TemporaryDirectory() as tmp:
            wtext(os.path.join(tmp, "a.hex"), make_hex(t.APP_BASE_ADDR, b"\x07" * 700))
            cwd = os.getcwd()
            os.chdir(tmp)
            try:
                rc, _, _ = run(t.cmd_hex2uf2, "a.hex", "out.uf2")
            finally:
                os.chdir(cwd)
            self.assertEqual(rc, 0)
            self.assertTrue(os.path.exists(os.path.join(tmp, "out.uf2")))

    def test_hex2uf2_refuses_the_standalone_image(self):
        rc, data, err = self.convert(0x1D000000, b"\x01" * 64)
        self.assertEqual(rc, 2)
        self.assertIsNone(data)
        self.assertIn("1d010000", err)

    def test_read_uf2_rejects_corruption(self):
        rc, data, _ = self.convert(t.APP_BASE_ADDR, b"\x05" * 600)
        broken = bytearray(data)
        broken[0] ^= 0xFF
        with self.assertRaisesRegex(t.ImageError, "magic"):
            t.read_uf2(bytes(broken))
        with self.assertRaisesRegex(t.ImageError, "multiple of 512"):
            t.read_uf2(data[:-1])

    def test_diff_ranges(self):
        self.assertEqual(t.diff_ranges(b"abcdef", b"abXYef"), [(2, 2)])
        self.assertEqual(t.diff_ranges(b"same", b"same"), [])

    def test_compare_reports_identical_and_different(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = []
            for name, blob in (("a", b"\x01" * 600), ("b", b"\x01" * 600), ("c", b"\x01" * 300 + b"\x09" + b"\x01" * 299)):
                hx, out = os.path.join(tmp, name + ".hex"), os.path.join(tmp, name + ".uf2")
                wtext(hx, make_hex(t.APP_BASE_ADDR, blob))
                run(t.cmd_hex2uf2, hx, out)
                paths.append(out)
            rc, so, _ = run(t.cmd_compare, paths[0], paths[1])
            self.assertEqual(rc, 0)
            self.assertIn("IDENTICAL", so)
            rc, so, _ = run(t.cmd_compare, paths[0], paths[2])
            self.assertEqual(rc, 1)
            self.assertIn("1 differing bytes in 1 range", so)


@unittest.skipUnless(os.path.exists(OFFICIAL), "official UF2 not present in firmware/backup")
class AgainstOfficialImage(unittest.TestCase):
    def test_official_uf2_is_valid(self):
        blocks, fams = t.read_uf2(rbytes(OFFICIAL))
        self.assertEqual(len(blocks), 537)
        self.assertEqual(fams, {t.FAMILY_ID})
        self.assertEqual(t.uf2_payload(blocks)[0], t.APP_BASE_ADDR)

    def test_pipeline_reproduces_the_official_uf2_byte_for_byte(self):
        """official UF2 -> Intel HEX -> hex2uf2 must give the identical UF2."""
        lo, payload = t.uf2_payload(t.read_uf2(rbytes(OFFICIAL))[0])
        with tempfile.TemporaryDirectory() as tmp:
            hx, out = os.path.join(tmp, "o.hex"), os.path.join(tmp, "o.uf2")
            wtext(hx, make_hex(lo, payload))
            rc, _, _ = run(t.cmd_hex2uf2, hx, out)
            self.assertEqual(rc, 0)
            self.assertEqual(rbytes(out), rbytes(OFFICIAL))
            rc, so, _ = run(t.cmd_compare, out, OFFICIAL)
            self.assertEqual(rc, 0)

    def test_the_standalone_hex_parses_with_valid_checksums(self):
        path = os.path.join(HERE, "..", "backup", "Cutcutgo_maker1_standalone_app.hex")
        if not os.path.exists(path):
            self.skipTest("standalone hex not present")
        img = t.parse_hex(rbytes(path).decode("ascii"))
        self.assertLess(min(img), t.APP_BASE_ADDR)      # linked at the start of flash


if __name__ == "__main__":
    unittest.main()
