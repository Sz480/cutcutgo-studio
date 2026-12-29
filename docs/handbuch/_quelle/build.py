"""Builds the Treecut handbook (docs/handbuch/*.html) from the page fragments in this folder.

    python docs/handbuch/_quelle/build.py

Each page is a fragment `<name>.html` (only the content). The template adds the side bar with the
logo, the navigation, previous/next and the footer. The result is plain HTML + CSS: it opens from
the app (Hilfe > Handbuch), in any browser from the file system, and works as GitHub Pages site
(folders starting with "_" are not published by GitHub Pages).
"""
from __future__ import annotations

import html
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent
ROOT = OUT.parent.parent
BRAND = ROOT / "studio" / "frontend" / "resources" / "brand"
FONT = ROOT / "studio" / "frontend" / "resources" / "fonts" / "montserrat"

# file, menu title, page title
PAGES = [
    ("index", "Willkommen", "Treecut Handbuch"),
    ("voraussetzungen", "1. Voraussetzungen", "Voraussetzungen: passt meine Maschine?"),
    ("bootloader", "2. Bootloader (einmalig)", "Bootloader aufspielen (einmalig)"),
    ("firmware", "3. Firmware aufspielen", "Treecut-Firmware aufspielen und aktualisieren"),
    ("app", "4. Treecut Studio einrichten", "Treecut Studio einrichten und starten"),
    ("erste-schritte", "5. Erste Zeichnung", "Erste Schritte: zeichnen und schneiden"),
    ("probleme", "6. Hilfe bei Problemen", "Hilfe bei Problemen"),
]

TEMPLATE = """<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{page_title} · Treecut</title>
<link rel="icon" href="assets/treecut-icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/style.css">
</head>
<body>
<input type="checkbox" id="nav-toggle" class="nav-toggle" aria-label="Menü">
<header class="topbar">
  <label for="nav-toggle" class="burger" aria-hidden="true">☰</label>
  <a href="index.html" class="topbar-logo"><img src="assets/treecut-logo-white.svg" alt="Treecut"></a>
  <span class="topbar-sub">Handbuch</span>
</header>
<nav class="sidebar">
  <a href="index.html" class="sidebar-logo"><img src="assets/treecut-logo-white.svg" alt="Treecut"><span>Handbuch</span></a>
  <ul>
{nav}
  </ul>
  <p class="sidebar-note">Für den Cricut Maker 1 mit der Hauptplatine ATH-84-112-X3.</p>
</nav>
<main class="content">
<article>
<h1>{page_title}</h1>
{body}
</article>
<nav class="pager">{prev}{next}</nav>
<footer>
  <p>Treecut Studio und Treecut-Firmware. Installationsschritte und Bilder nach der
  <a href="https://virtualabs.github.io/cutcutgo/">CutcutGo-Dokumentation</a> von Damien „virtualabs“ Cauquil (MIT-Lizenz),
  angepasst für Treecut.</p>
  <p>Kein Produkt von Cricut, Inc. „Cricut“ und „Cricut Maker“ sind Marken ihres Inhabers.</p>
</footer>
</main>
</body>
</html>
"""


def slug(text: str) -> str:
    """Anchor of a heading: "Update und zurück" -> "update-und-zurück"."""
    t = re.sub(r"<[^>]+>", "", text).strip().lower()
    t = re.sub(r"[^\w\s-]", "", t)
    return re.sub(r"\s+", "-", t)


def build() -> None:
    assets = OUT / "assets"
    assets.mkdir(exist_ok=True)
    for name in ("treecut-icon.svg", "treecut-logo.svg", "treecut-logo-white.svg"):
        shutil.copyfile(BRAND / name, assets / name)
    shutil.copyfile(FONT / "Montserrat-SemiBold.ttf", assets / "Montserrat-SemiBold.ttf")
    shutil.copyfile(FONT / "OFL.txt", assets / "Montserrat-OFL.txt")
    shutil.copyfile(HERE / "style.css", assets / "style.css")

    for i, (name, menu, title) in enumerate(PAGES):
        body = (HERE / f"{name}.html").read_text(encoding="utf-8").strip()
        active = ' class="active" aria-current="page"'
        nav = "\n".join(
            f'    <li><a href="{n}.html"{active if n == name else ""}>{html.escape(m)}</a></li>'
            for n, m, _ in PAGES)
        prev = (f'<a class="prev" href="{PAGES[i - 1][0]}.html">← {html.escape(PAGES[i - 1][1])}</a>'
                if i > 0 else "<span></span>")
        nxt = (f'<a class="next" href="{PAGES[i + 1][0]}.html">{html.escape(PAGES[i + 1][1])} →</a>'
               if i + 1 < len(PAGES) else "<span></span>")
        body = re.sub(r"<h2>(.*?)</h2>", lambda m: f'<h2 id="{slug(m.group(1))}">{m.group(1)}</h2>', body)
        page = TEMPLATE.format(page_title=html.escape(title), nav=nav, body=body, prev=prev, next=nxt)
        # every local link to a page and anchor must exist
        for target in re.findall(r'href="([a-z-]+\.html)(?:#[^"]*)?"', page):
            assert (HERE / target).exists(), f"{name}: link to missing page {target}"
        # every local image must exist
        for src in re.findall(r'src="(img/[^"]+)"', page):
            assert (OUT / src).exists(), f"{name}: missing {src}"
        (OUT / f"{name}.html").write_text(page, encoding="utf-8", newline="\n")
        print("page", name)


if __name__ == "__main__":
    build()
