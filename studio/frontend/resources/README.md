# Fonts shipped with the app

The app lists every `.ttf` / `.otf` below `resources/fonts` and `resources/fonts-local` as an outline font for text objects (blade), next to the fonts installed in Windows (`src/main/fonts.ts`). Variable fonts (`*VariableFont*`) are skipped: the parser draws only their default weight, so the static files are used.

## `fonts/` (in git)

| Font | Licence |
|---|---|
| Montserrat (18 static styles, Thin to Black, upright and italic) | SIL Open Font License 1.1, `fonts/montserrat/OFL.txt` (copyright 2024 The Montserrat.Git Project Authors) |

The licence text has to stay with the font files.

## `fonts-local/` (in git because the repository is private; personal-use fonts)

| Font | Licence |
|---|---|
| Autography (Hendra Pratama Typework) | Personal use only, no commercial use, no redistribution without a licence (`HPF_Agreement.pdf`, contact hptypework@gmail.com) |
| Afrah Regular | no licence file came with it: treated as personal use |

They are in git only because the repository is private (confirmed by the owner, 2026-12-29). **Before the repository, a release or a build with this folder is ever made public or given to anyone: remove `fonts-local/` (and its history, if needed) or get a licence that allows redistribution.** The app works without the folder, it then lists the other fonts.

Overlapping outlines of connected script fonts (Autography) are cut as they are; merging them is part of the open phase 3 work (weld).
