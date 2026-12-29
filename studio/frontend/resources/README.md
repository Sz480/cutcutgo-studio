# Fonts shipped with the app

The app lists every `.ttf` / `.otf` below `resources/fonts` as an outline font for text objects (blade), on every system, followed by the installed fonts (Windows: registry list; macOS: `/System/Library/Fonts`, `/Library/Fonts`, `~/Library/Fonts`; Linux: the usual font folders). Code: `src/main/fonts.ts`. Variable fonts (`*VariableFont*`) and `.ttc` collections are skipped: the parser draws only one face of them.

New text for the blade uses Arial if it is installed, otherwise Montserrat Regular. Single-line fonts for the pen are separate (`src/renderer/assets/fonts/single-line`).

| Folder | Font | Licence |
|---|---|---|
| `fonts/montserrat/` | Montserrat, 18 static styles (Thin to Black, upright and italic) | SIL Open Font License 1.1 (`OFL.txt`, keep it with the files) |
| `fonts/autography/` | Autography (Hendra Pratama Typework), connected script | personal use only (`HPF_Agreement.pdf`) |
| `fonts/afrah/` | Afrah Regular | no licence file came with it: treated as personal use |

The project is private and not published (owner, 2026-12-29), so all fonts are in git.

Overlapping outlines of connected script fonts (Autography) are cut as they are; merging them (weld) is on the roadmap.
