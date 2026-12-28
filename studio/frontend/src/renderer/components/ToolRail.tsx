interface Props {
  onOpenFile: () => void
  onFit: () => void
}

interface Item {
  label: string
  icon: JSX.Element
  onClick?: () => void
  active?: boolean
  soon?: boolean
}

const I = {
  select: <path d="M5 3l14 8-6 1.5L10 19z" />,
  open: <path d="M3 7h6l2 2h10v10H3z" />,
  shapes: <><rect x="3" y="11" width="8" height="8" /><circle cx="16" cy="8" r="5" /></>,
  text: <path d="M5 5h14M12 5v14" />,
  fit: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
}

/** Narrow tool column on the left. Shapes and text come in a later step. */
export function ToolRail({ onOpenFile, onFit }: Props) {
  const items: Item[] = [
    { label: 'Auswählen', icon: I.select, active: true },
    { label: 'Datei öffnen', icon: I.open, onClick: onOpenFile },
    { label: 'Formen (kommt)', icon: I.shapes, soon: true },
    { label: 'Text (kommt)', icon: I.text, soon: true },
    { label: 'Ganze Matte zeigen', icon: I.fit, onClick: onFit },
  ]
  return (
    <nav className="w-14 flex flex-col items-center gap-1 py-2 bg-neutral-900 border-r border-neutral-800">
      {items.map(it => (
        <button
          key={it.label}
          title={it.label}
          aria-label={it.label}
          onClick={it.onClick}
          disabled={it.soon}
          className={`w-10 h-10 flex items-center justify-center rounded ${
            it.active ? 'bg-blue-600/25 text-blue-300' : 'text-neutral-300 hover:bg-neutral-800'
          } disabled:opacity-30 disabled:hover:bg-transparent`}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            {it.icon}
          </svg>
        </button>
      ))}
    </nav>
  )
}
