import { useEffect } from 'react'
import { IconMark, WordMark } from './BrandLogo'

export const APP_NAME = 'Treecut Studio'

/** Help > Über Treecut Studio: name, versions and where the parts come from (licences). */
export function AboutDialog({ appVersion, firmwareVersion, onClose }: {
  appVersion: string | null
  firmwareVersion: string | null
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Über ${APP_NAME}`}
        className="w-[34rem] max-w-[92vw] max-h-[90vh] overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900 p-6 text-sm text-neutral-200 shadow-2xl"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-4">
          <IconMark className="h-16 w-16 flex-shrink-0" />
          <div>
            <WordMark className="h-9 text-neutral-50" />
            <div className="mt-1 text-neutral-400">Studio für den Cricut Maker 1</div>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-[8rem_1fr] gap-y-1 text-xs">
          <dt className="text-neutral-400">App</dt><dd>{appVersion ?? '–'}</dd>
          <dt className="text-neutral-400">Firmware</dt><dd>{firmwareVersion ?? 'nicht verbunden'}</dd>
        </dl>
        <section className="mt-5 rounded border border-amber-600/50 bg-neutral-800/60 p-3 text-xs text-neutral-300">
          <h3 className="mb-1.5 text-sm font-semibold text-neutral-100">Voraussetzung: die richtige Hauptplatine</h3>
          <p>
            Treecut läuft nur auf dem <span className="text-neutral-100">Cricut Maker 1</span> (Modell CXPL301) mit der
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
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button className="rounded bg-neutral-700 px-2.5 py-1 text-neutral-100 hover:bg-neutral-600"
              onClick={() => window.electron.ipcRenderer.send('help:open', 'voraussetzungen.html')}>
              Schritt für Schritt im Handbuch
            </button>
            <span>Original:{' '}
              <a className="text-blue-400 underline" href="https://virtualabs.github.io/cutcutgo/setup.html" target="_blank" rel="noreferrer">
                CutcutGo-Anleitung
              </a>
            </span>
          </p>
        </section>
        <div className="mt-5 space-y-2 text-xs text-neutral-400">
          <p>
            Treecut baut auf <span className="text-neutral-200">CutcutGo</span> von Damien Cauquil (virtualabs) auf:
            Firmware und Bootloader (MIT) sowie der Gerätetreiber aus inkscape-cutcutgo (GPLv2, wie diese App).
            Die Firmware enthält <span className="text-neutral-200">GRBL</span> (GPLv3) und Ideen aus
            <span className="text-neutral-200"> Vitro-Media-Lab/Cricut-Maker-Servo</span> (MIT).
          </p>
          <p>Schriften: Hershey und EMS (Strichschriften, MIT/OFL), Montserrat (SIL OFL).</p>
          <p>Kein Produkt von Cricut, Inc. „Cricut“ und „Cricut Maker“ sind Marken ihres Inhabers.</p>
        </div>
        <div className="mt-6 flex justify-end">
          <button onClick={onClose} autoFocus
            className="rounded bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-500">Schließen</button>
        </div>
      </div>
    </div>
  )
}
