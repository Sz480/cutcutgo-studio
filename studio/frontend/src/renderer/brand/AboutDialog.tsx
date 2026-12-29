import { useEffect, type ReactNode } from 'react'
import { IconMark, WordMark } from './BrandLogo'

export const APP_NAME = 'Treecut Studio'
export type AboutKind = 'studio' | 'firmware'

const openHandbook = (page: string) => window.electron.ipcRenderer.send('help:open', page)

/** Frame shared by both about dialogs: logo, subtitle, content, close button. */
function AboutFrame({ label, subtitle, onClose, children }: {
  label: string
  subtitle: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={label}
        className="w-[34rem] max-w-[92vw] max-h-[90vh] overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900 p-6 text-sm text-neutral-200 shadow-2xl"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-4">
          <IconMark className="h-16 w-16 flex-shrink-0" />
          <div>
            <WordMark className="h-9 text-neutral-50" />
            <div className="mt-1 text-neutral-400">{subtitle}</div>
          </div>
        </div>
        {children}
        <div className="mt-6 flex justify-end">
          <button onClick={onClose} autoFocus
            className="rounded bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-500">Schließen</button>
        </div>
      </div>
    </div>
  )
}

const handbookBtn = 'rounded bg-neutral-700 px-2.5 py-1 text-xs text-neutral-100 hover:bg-neutral-600'
const strong = 'text-neutral-200'

/** Hilfe > Über Treecut Studio: the desktop app. */
export function AboutStudio({ appVersion, onClose }: { appVersion: string | null; onClose: () => void }) {
  return (
    <AboutFrame label={`Über ${APP_NAME}`} subtitle="Studio: entwerfen, zeichnen und schneiden" onClose={onClose}>
      <dl className="mt-5 grid grid-cols-[8rem_1fr] gap-y-1 text-xs">
        <dt className="text-neutral-400">Version</dt><dd>{appVersion ?? '–'}</dd>
        <dt className="text-neutral-400">Lizenz</dt><dd>GNU GPL v2</dd>
      </dl>
      <p className="mt-4 text-xs text-neutral-300">
        Treecut Studio bereitet SVG-Dateien, Bilder, Formen und Text für den Cricut Maker 1 auf, platziert sie auf der
        Matte und schickt die Wege an die Treecut-Firmware. Kein Konto, keine Cloud, kein Design Space.
      </p>
      <p className="mt-3 flex flex-wrap gap-2">
        <button className={handbookBtn} onClick={() => openHandbook('app.html')}>Handbuch: Treecut Studio</button>
        <button className={handbookBtn} onClick={() => openHandbook('erste-schritte.html')}>Handbuch: Erste Zeichnung</button>
      </p>
      <div className="mt-5 space-y-2 text-xs text-neutral-400">
        <p>
          Der Gerätetreiber und die Wegoptimierung stammen aus <span className={strong}>inkscape-cutcutgo</span> von
          Damien Cauquil (virtualabs), das auf <span className={strong}>inkscape-silhouette</span> aufbaut (GPL v2).
        </p>
        <p>Schriften: Hershey und EMS (Strichschriften für den Stift, MIT/OFL), Montserrat (SIL OFL).</p>
        <p>Bis Dezember 2026 hieß die App „CutCutGo Studio“; deren Projekte (.ccgproj) lassen sich weiter öffnen.</p>
        <p>Kein Produkt von Cricut, Inc. „Cricut“ und „Cricut Maker“ sind Marken ihres Inhabers.</p>
      </div>
    </AboutFrame>
  )
}

/** Hilfe > Über Treecut Firmware: the firmware on the machine, the board it needs, where it comes from. */
export function AboutFirmware({ connected, version, build, onClose }: {
  connected: boolean
  version: string | null
  build: number | null
  onClose: () => void
}) {
  return (
    <AboutFrame label="Über Treecut Firmware" subtitle="Firmware für den Cricut Maker 1" onClose={onClose}>
      <dl className="mt-5 grid grid-cols-[8rem_1fr] gap-y-1 text-xs">
        <dt className="text-neutral-400">Version</dt>
        <dd>{connected ? (version ?? 'Entwicklungsstand') : 'Maschine nicht verbunden'}</dd>
        {connected && build != null && (<><dt className="text-neutral-400">Build</dt><dd className="font-mono">{build}</dd></>)}
        <dt className="text-neutral-400">USB-Name</dt><dd>Treecut (Cricut Maker 1)</dd>
        <dt className="text-neutral-400">Lizenz</dt><dd>MIT (CutcutGo), enthält GRBL (GPL v3)</dd>
      </dl>

      <section className="mt-5 rounded border border-amber-600/50 bg-neutral-800/60 p-3 text-xs text-neutral-300">
        <h3 className="mb-1.5 text-sm font-semibold text-neutral-100">Voraussetzung: die richtige Hauptplatine</h3>
        <p>
          Die Firmware läuft nur auf dem <span className="text-neutral-100">Cricut Maker 1</span> (Modell CXPL301) mit der
          Hauptplatine <span className="font-mono text-neutral-100">ATH-84-112-X3</span> und dem Mikrocontroller
          <span className="font-mono text-neutral-100"> PIC32MX470F512L</span>. Andere Platinen, Maker 3, Explore, Joy
          und Venture werden nicht unterstützt.
        </p>
        <p className="mt-1.5">
          Einmalig muss der CutcutGo-Bootloader (cutcutgo-bl v2.0) aufgespielt werden: Loch in den Gehäuseboden,
          6-polige Stiftleiste an den Debug-Anschluss auf der Unterseite der Hauptplatine löten, Programmer
          Microchip SNAP oder PICkit 3 mit MPLAB IPE. Das löscht die Cricut-Firmware dauerhaft (kein Design Space mehr).
          Danach geht jedes Update per USB: Pause gedrückt halten und einschalten, die UF2-Datei auf das Laufwerk
          „CutcutGo“ kopieren.
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-2">
          <button className={handbookBtn} onClick={() => openHandbook('voraussetzungen.html')}>Handbuch: Voraussetzungen</button>
          <button className={handbookBtn} onClick={() => openHandbook('bootloader.html')}>Handbuch: Bootloader</button>
          <button className={handbookBtn} onClick={() => openHandbook('firmware.html')}>Handbuch: Firmware aufspielen</button>
        </p>
      </section>

      <div className="mt-5 space-y-2 text-xs text-neutral-400">
        <p>
          Die Treecut-Firmware baut auf <span className={strong}>CutcutGo</span> von Damien Cauquil (virtualabs) auf, der
          die Maschine als Erster von Design Space befreit hat; von dort stammen Bootloader und Grundlage (MIT). Treecut
          ersetzt die Motorsteuerung durch eine Servo-Regelung und ergänzt Matte, Tasten, Lampe und Farbsensor.
        </p>
        <p>
          Sie enthält <span className={strong}>GRBL 1.1</span> (GPL v3) und übernimmt Ideen und Pinbelegungen aus
          <span className={strong}> Vitro-Media-Lab/Cricut-Maker-Servo</span> (MIT). Bis Version 1.7.0 hieß sie CutcutGo.
        </p>
        <p>
          Original:{' '}
          <a className="text-blue-400 underline" href="https://virtualabs.github.io/cutcutgo/" target="_blank" rel="noreferrer">
            CutcutGo-Dokumentation
          </a>
        </p>
      </div>
    </AboutFrame>
  )
}
