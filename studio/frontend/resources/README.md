# Fonts shipped with the app

The app lists every `.ttf` / `.otf` below `resources/fonts` and `resources/fonts-local` as an outline font for text objects (blade), next to the fonts installed in Windows (`src/main/fonts.ts`). Variable fonts (`*VariableFont*`) are skipped: the parser draws only their default weight, so the static files are used.

## `fonts/` (in git)

| Font | Licence |
|---|---|
| Montserrat (18 static styles, Thin to Black, upright and italic) | SIL Open Font License 1.1, `fonts/montserrat/OFL.txt` (copyright 2024 The Montserrat.Git Project Authors) |

The licence text has to stay with the font files.

## `fonts-local/` (NOT in git, listed in `.gitignore`)

| Font | Licence |
|---|---|
| Autography (Hendra Pratama Typework) | Personal use only, no commercial use, no redistribution without a licence (`HPF_Agreement.pdf`, contact hptypework@gmail.com) |
| Afrah Regular | no licence file came with it: treated as personal use |

These files exist only on the computer they were copied to. On another computer (or after a fresh clone) they are simply missing and the app lists the other fonts. To commit them anyway, first get the licence that allows it, then remove the line in `.gitignore`.

Overlapping outlines of connected script fonts (Autography) are cut as they are; merging them is part of the open phase 3 work (weld).
