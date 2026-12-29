# Start prompt for the next session (written 2026-12-29, evening)

Copy everything below the line into a new Claude Code session in `D:\Git\private\cutcutgo-studio`.

---

Wir machen mit Treecut Studio weiter (bis 2026-12-29 CutCutGo Studio) (App + eigene Firmware für meinen Cricut Maker 1). Bitte auf Deutsch, kleine Schritte, die ich an der Maschine prüfe, Doku pflegen, selbst committen und pushen.

**Zuerst lesen:** `docs/PROJECT_CONTEXT.md` (Abschnitt "Where to continue"), `firmware/COMMANDS.md`, die letzten Einträge in `firmware/DEVLOG.md` und `firmware/RELEASE_NOTES.md`, `docs/APP_PLAN.md`. Regeln aus dem Memory beachten (nie Ctrl-X, `!` oder `$X` senden; Interrupt-Änderungen nur mit Prüfung im Disassembly; die fünf MPLAB-Dateien in `firmware/treecut.X/nbproject/` und `firmware/backup/` nie committen).

**Stand:** Firmware **Treecut 1.8.1** (Build-ID 26122907) läuft und ist bestätigt (1.8.0 = Umbenennung, 1.8.1 = X-Verfahrweg 345 mm). Der Stand dahinter (1.7.0) hat: nur noch benötigte Befehle, Geschwindigkeiten 25 / 35 / 40 mm/s, Encoder-Interrupt über dem Regeltakt. Falls noch nicht geschehen: 1.8.0 an der Maschine bestätigen ($I = [FW:1.8.0:26122906], USB-Name im Geräte-Manager) und 1.7.0 (Tasten, Home, USB, `$I`, `$VA`, Herz mit Normal und Schnell ohne Stufen, App zweimal neu starten).

**Offene Punkte (neue Funktionen):**
- Firmware: echtes Abbrechen eines Jobs (Kandidat für 1.8), Pause-Taste, C-Taste als Job-Start mit Bestätigung in der App, Einstellungen gehen beim Ausschalten verloren, leichtes X-Ruckeln.
- App: geführter Job-Dialog, Warnung bei ungespeicherten Änderungen, Phase 3 (Buchstaben verschmelzen, Pfadreihenfolge, Schleppmesser-Ausgleich).
- Geparkt: Print-then-Cut (Sensor ist geeignet, siehe `docs/VITRO_COMPARISON.md`).
