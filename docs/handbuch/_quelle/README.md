# Treecut Handbuch: Quellen

Das Handbuch (`docs/handbuch/*.html`) wird aus den Seiten-Bausteinen in diesem Ordner erzeugt:

```
python docs/handbuch/_quelle/build.py
```

- `<seite>.html`: nur der Inhalt einer Seite. Reihenfolge, Menütitel und Seitentitel stehen in `PAGES` in `build.py`.
- `style.css`: das Aussehen (Treecut-Farben, hell und dunkel, schmale Bildschirme). Wird nach `assets/` kopiert.
- Logo und Icon kommen aus `studio/frontend/resources/brand/`, die Schrift Montserrat (SIL OFL) aus `studio/frontend/resources/fonts/`.
- Das Skript prüft, dass jedes eingebundene Bild und jede verlinkte Seite existiert, und setzt Sprungmarken an die `<h2>`-Überschriften.

Nach einer Änderung an einem Baustein, am Stil oder am Logo das Skript erneut ausführen und die erzeugten Dateien mit committen.

## Öffnen

- In der App: **Hilfe › Handbuch** (F1), eigenes Fenster; **Hilfe › Handbuch im Browser öffnen**. Code: `studio/frontend/src/main/handbook.ts`.
- Direkt: `docs/handbuch/index.html` im Browser.
- GitHub Pages: Quelle „Deploy from a branch“, Ordner `/docs`; das Handbuch liegt dann unter `/handbuch/`. Ordner mit `_` (wie dieser) werden nicht veröffentlicht. Für ein privates Repository braucht GitHub Pages einen kostenpflichtigen Plan.

## Bilder

`docs/handbuch/img/` enthält die Bilder der [CutcutGo-Dokumentation](https://virtualabs.github.io/cutcutgo/setup.html) von Damien „virtualabs“ Cauquil (Repository unter MIT-Lizenz), verkleinert (höchstens 1400 px, JPEG-Qualität 82). Inhaltlich folgen die Kapitel 1 bis 3 der dortigen Installationsanleitung, angepasst an Treecut.
