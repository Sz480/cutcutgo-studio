"""Render the Treecut icon (resources/brand/treecut-icon.svg) to PNG files and a Windows ICO.

    python scripts/brand_raster.py            (from studio/frontend, after node scripts/brand.mjs)

Uses Microsoft Edge in headless mode to draw the SVG (no extra package) and Pillow for the ICO.
Writes resources/brand/png/treecut-<size>.png, resources/icon.png (512) and resources/icon.ico.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

FE = Path(__file__).resolve().parent.parent
BRAND = FE / "resources" / "brand"
SIZES = [16, 24, 32, 48, 64, 128, 256, 512]
EDGE_CANDIDATES = [
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]


def edge() -> Path:
    for p in EDGE_CANDIDATES:
        if p.exists():
            return p
    sys.exit("Microsoft Edge not found")


def render(svg: Path, size: int, out: Path, tmp: Path) -> None:
    html = tmp / f"icon_{size}.html"
    html.write_text(
        "<!doctype html><html><head><style>html,body{margin:0;background:transparent}"
        f"img{{display:block;width:{size}px;height:{size}px}}</style></head>"
        f'<body><img src="{svg.as_uri()}"></body></html>',
        encoding="utf-8",
    )
    # Edge does not go below a minimum window width: draw at least 64 px wide, then crop.
    win = max(size, 64)
    subprocess.run(
        [str(edge()), "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
         "--default-background-color=00000000", f"--window-size={win},{win}",
         f"--user-data-dir={tmp / 'profile'}", f"--screenshot={out}", html.as_uri()],
        check=True, capture_output=True, timeout=60,
    )
    img = Image.open(out).convert("RGBA").crop((0, 0, size, size))
    img.save(out)


def main() -> None:
    svg = BRAND / "treecut-icon.svg"
    png_dir = BRAND / "png"
    png_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        for s in SIZES:
            render(svg, s, png_dir / f"treecut-{s}.png", tmp)
            print("png", s)
    shutil.copyfile(png_dir / "treecut-512.png", FE / "resources" / "icon.png")
    imgs = [Image.open(png_dir / f"treecut-{s}.png") for s in [16, 24, 32, 48, 64, 128, 256]]
    imgs[-1].save(FE / "resources" / "icon.ico", sizes=[(i.width, i.height) for i in imgs], append_images=imgs[:-1])
    print("icon.png and icon.ico written")


if __name__ == "__main__":
    main()
