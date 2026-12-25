"""Guards for build.py. Run: python -m unittest discover -s firmware/tools"""
import os
import unittest

import build as b


class BuildDefinition(unittest.TestCase):
    def test_every_listed_source_exists_and_none_is_duplicated(self):
        self.assertEqual(len(b.SOURCES), len(set(b.SOURCES)))
        for s in b.SOURCES:
            self.assertTrue(os.path.exists(os.path.join(b.PROJECT, s + ".c")), s)

    def test_no_project_source_is_forgotten(self):
        """Every .c file under src/ (outside the vendor packs) is part of the build."""
        listed = {s + ".c" for s in b.SOURCES}
        found = set()
        for root, _dirs, files in os.walk(os.path.join(b.PROJECT, "src")):
            for f in files:
                if f.endswith(".c"):
                    found.add(os.path.relpath(os.path.join(root, f), b.PROJECT).replace(os.sep, "/"))
        forgotten = sorted(p for p in found - listed if not p.startswith("src/packs/"))
        self.assertEqual(forgotten, [], "add these to SOURCES in build.py (and check the link order)")

    def test_command_lines_match_what_mplab_x_issues(self):
        cc = b.compile_cmd("gcc", "C:/dfp", "out", "src/hal/motor")
        for flag in ("-Werror", "-Wall", "-DBOOTLOADER_MODE", "-mprocessor=32MX470F512L",
                     "-ffunction-sections", "-fno-common", "-mdfp=C:/dfp",
                     "-DXPRJ_cutcutgo_bl=cutcutgo_bl"):
            self.assertIn(flag, cc)
        self.assertEqual(cc[cc.index("-o") + 2], "src/hal/motor.c")

    def test_link_order_is_the_source_order_and_uses_the_bootloader_script(self):
        ld = b.link_cmd("gcc", "C:/dfp", "out")
        objs = [a for a in ld if a.endswith(".o")]
        self.assertEqual(len(objs), len(b.SOURCES))
        self.assertEqual([os.path.relpath(o, "out/obj")[:-2].replace(os.sep, "/") for o in objs], b.SOURCES)
        self.assertTrue(any("p32MX470F512H.bl.ld" in a for a in ld))

    def test_missing_compiler_is_reported_clearly(self):
        with self.assertRaisesRegex(FileNotFoundError, "xc32"):
            b.tool("C:/does/not/exist", "xc32-gcc")


if __name__ == "__main__":
    unittest.main()
