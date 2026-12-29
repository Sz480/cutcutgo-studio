import { useEffect, useRef, useState } from 'react'
import { SHAPES, type ShapeKind } from '../design/shapes'

interface Props {
  onOpenFile: () => void
  onFit: () => void
  onAddShape: (kind: ShapeKind) => void
  onAddText: () => void
}

const I = {
  image: <><rect x="3" y="5" width="14" height="14" rx="1.5" /><path d="M3 15l4-4 4 4 2-2 4 4" /><circle cx="13" cy="9" r="1.3" /><path d="M20 3v6M17 6h6" /></>,
  shapes: <><rect x="3" y="11" width="8" height="8" /><circle cx="16" cy="8" r="5" /></>,
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  fit: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
}

const SHAPE_ICON: Record<ShapeKind, JSX.Element> = {
  rect: <rect x="3" y="6" width="18" height="12" />,
  ellipse: <circle cx="12" cy="12" r="8" />,
  polygon: <path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" />,
  star: <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  line: <path d="M4 20L20 4" />,
}

const Icon = ({ children }: { children: JSX.Element }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
    {children}
  </svg>
)

const railBtn = (active = false) =>
  `w-14 py-1.5 flex flex-col items-center gap-0.5 rounded text-[10px] leading-tight ${active ? 'bg-blue-600/25 text-blue-300' : 'text-neutral-300 hover:bg-neutral-800'}`

/** Narrow tool column on the left: everything that adds content to the design. */
export function ToolRail({ onOpenFile, onFit, onAddShape, onAddText }: Props) {
  const [shapesOpen, setShapesOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!shapesOpen) return
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setShapesOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setShapesOpen(false) }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc) }
  }, [shapesOpen])

  return (
    <nav className="w-16 flex flex-col items-center gap-1 py-2 bg-neutral-900 border-r border-neutral-800 relative z-20" aria-label="Werkzeuge">
      <span className="text-[9px] uppercase tracking-wide text-neutral-500 mb-0.5">Einfügen</span>
      <button title="Bild oder SVG-Datei zum Design hinzufügen (Strg+I)" aria-label="Bild oder SVG einfügen" onClick={onOpenFile} className={railBtn()}>
        <Icon>{I.image}</Icon>Bild/SVG
      </button>
      <div ref={menuRef} className="relative">
        <button title="Formen" aria-label="Formen" aria-expanded={shapesOpen} onClick={() => setShapesOpen(o => !o)}
          className={railBtn(shapesOpen)}><Icon>{I.shapes}</Icon>Formen</button>
        {shapesOpen && (
          <div role="menu" className="absolute left-16 top-0 w-44 rounded-lg border border-neutral-700 bg-neutral-900 shadow-xl p-1">
            {SHAPES.map(s => (
              <button key={s.kind} role="menuitem"
                onClick={() => { onAddShape(s.kind); setShapesOpen(false) }}
                className="w-full flex items-center gap-3 px-2 py-1.5 rounded text-sm text-neutral-200 hover:bg-neutral-800">
                <Icon>{SHAPE_ICON[s.kind]}</Icon>{s.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button title="Text hinzufügen" aria-label="Text" onClick={onAddText} className={railBtn()}><Icon>{I.text}</Icon>Text</button>
      <div className="w-8 border-t border-neutral-800 my-1" />
      <span className="text-[9px] uppercase tracking-wide text-neutral-500 mb-0.5">Ansicht</span>
      <button title="Zoom so einstellen, dass die ganze Matte zu sehen ist (Mausrad: zoomen, leere Fläche ziehen: verschieben)"
        aria-label="Ganze Matte zeigen" onClick={onFit} className={railBtn()}><Icon>{I.fit}</Icon>Ganze Matte</button>
    </nav>
  )
}
