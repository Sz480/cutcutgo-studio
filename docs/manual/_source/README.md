# Treecut manual: sources

The user manual (German, `docs/manual/*.html`) is generated from the page fragments in this folder:

```
python docs/manual/_source/build.py
```

- `<page>.html`: only the content of one page. Order, menu title and page title are in `PAGES` in `build.py`.
- `style.css`: the look (Treecut colours, light and dark, narrow screens). Copied to `assets/`.
- Logo and icon come from `studio/frontend/resources/brand/`, the Montserrat font (SIL OFL) from `studio/frontend/resources/fonts/`.
- The script checks that every image and every linked page exists and adds anchors to the `<h2>` headings.

After changing a fragment, the style or the logo, run the script again and commit the generated files with the sources.

## Opening

- In the app: **Hilfe › Handbuch** (F1), own window. Code: `studio/frontend/src/main/handbook.ts`.
- Directly: `docs/manual/index.html` in a browser.
- GitHub Pages (not used, the project is private): source "Deploy from a branch", folder `/docs`; the manual would be at `/manual/`. Folders starting with `_` (like this one) are not published.

## Images

`docs/manual/img/` holds the images of the [CutcutGo documentation](https://virtualabs.github.io/cutcutgo/setup.html) by Damien "virtualabs" Cauquil (repository under the MIT licence), scaled down (at most 1400 px, JPEG quality 82). Chapters 1 to 3 follow its installation guide, adapted to Treecut.
