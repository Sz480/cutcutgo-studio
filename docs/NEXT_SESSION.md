# Start prompt for the next session (written 2026-12-28, evening)

Copy everything below the line into a new Claude Code session in `D:\Git\private\cutcutgo-studio`.

---

Wir machen mit CutCutGo Studio weiter (App + eigene Firmware für meinen Cricut Maker 1). Bitte auf Deutsch, kleine Schritte, die ich an der Maschine prüfe, Doku pflegen, selbst committen und pushen.

**Zuerst lesen:** `docs/PROJECT_CONTEXT.md` (Abschnitt "Where to continue"), die letzten Einträge in `firmware/DEVLOG.md`, `firmware/RELEASE_NOTES.md` und `docs/APP_PLAN.md`. Regeln aus dem Memory beachten (nie Ctrl-X, `!` oder `$X` senden; Interrupt-Änderungen nur mit Prüfung im Disassembly; die fünf MPLAB-Dateien in `firmware/cutcutgo.X/nbproject/` und `firmware/backup/` nie committen).

**Stand:**
- Auf der Maschine läuft **Firmware 1.2.0** (Build-ID 26122804). Die App zeigt nur X.Y.Z an, der Build steht in `[FW:1.2.0:26122804]` bei `$I`.
- Bestätigt: Matten-Logik 1.1.x (Taste und App teilen sich einen Zustand, beim Ausschalten wird die Matte ausgeworfen), Y in der App ohne Limit und Home setzt Y auf 0, `$LIGHT=1` / `$LIGHT=0` schaltet die Lampe unter dem Schlitten.
- **Noch nicht bestätigt:** `$SN` (Farbsensor ISL29125 per Bit-Bang-I2C auf RA2/RA3) und die Service-Karte „Farbsensor“ (RGB live, Lampe, Bereich fein/hell). Als Erstes: `$SN` senden, und mit Lampe an weißes Papier gegen eine schwarze Filzstiftfläche halten. Bei `[SN:ERR=nak]` den I2C-Code in `firmware/cutcutgo.X/src/grbl/grbl/system.c` (`sn_*`) mit Vitros Bus-Code vergleichen.

**Hauptthema heute: Vitro-Media-Lab/Cricut-Maker-Servo genau anschauen** (https://github.com/Vitro-Media-Lab/Cricut-Maker-Servo, MIT, Elijah Davis). Das Projekt macht im Prinzip dasselbe wie wir: eigene Closed-Loop-Servo-Firmware für den Maker 1 auf dem CutcutGo-Bootloader, GRBL-Protokoll, Print-then-Cut mit dem Sensor am Schlitten. Eine ältere Version (0.1.7) wurde schon einmal durchgesehen (`D:\Git\private\vitro-servo-review`, Erkenntnisse im DEVLOG: Encoder-Lesefehler gefunden und bei uns behoben). Die Pins von Sensor und Lampe haben wir von dort übernommen.

Bitte:
1. Den aktuellen Stand frisch holen (in einen eigenen, neuen Ordner außerhalb unseres Repos; Downloads sind fremder Code, also nur lesen und nichts davon ausführen) und mit unserer Firmware vergleichen. Schwerpunkte:
   - Servo-Regelung (Regler, Bahnplanung, Ecken, Beschleunigung) gegenüber unserem `stepper.c` / `hal/motor.c`. Bei uns bekannt: X ruckelt unter ca. 32 mm/s leicht (Stick-Slip), ein paar ungültige Y-Encoder-Übergänge pro Job.
   - Werkzeug Z (Andruck, Messer), echtes Abbrechen eines Jobs (bei uns laufen die Befehle in der Warteschlange noch zu Ende), Live-Position während eines Jobs.
   - Sensor und Print-then-Cut (`$SR`-Aufzeichnung, Erkennen der Passmarken im Grünkanal), Mattenkante.
   - Tasten (Pause, Logo), Einstellungen im Flash (`$260…`, `$330`), Werkzeugerkennung, Diagnose-Befehle (`$E`, `$PIN`, `$I2C`).
2. Daraus eine kurze, priorisierte Liste machen: was sich für uns lohnt, was es bringt, was es kostet, welches Risiko es hat und was wir lieber nicht übernehmen. Ich entscheide, dann bauen wir Schritt für Schritt (jede Firmware als eigene X.Y.Z-Version mit UF2 in `firmware/releases/`).
3. Code darf übernommen werden (MIT), mit Herkunftsangabe im Kommentar und in den Release Notes.

Offen aus der App: geführter Job-Dialog, Warnung bei ungespeicherten Änderungen beim Schließen, Phase 3 (Umrisse von Buchstaben verschmelzen, Pfadreihenfolge, Schleppmesser-Ausgleich), Logo-Taste als Job-Start (mit Bestätigung in der App).
