import type { ReactNode } from 'react'

// Small shared building blocks so every panel looks the same.

export const inputCls =
  'bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-sm text-neutral-100 ' +
  'focus:outline-none focus:border-blue-500 disabled:opacity-50'

export const btnCls =
  'px-3 py-1.5 rounded text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{title}</h3>
      {children}
    </section>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-neutral-200">
      <span className="text-neutral-400 text-xs">{label}</span>
      {children}
    </label>
  )
}

export function Segmented<T extends string>({
  value, options, onChange,
}: {
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded border border-neutral-700 overflow-hidden" role="radiogroup">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 px-2 py-1.5 text-xs ${
            value === o.value ? 'bg-blue-600 text-white' : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Number input in mm that only commits valid numbers (on blur or Enter). */
export function NumberField({
  label, value, onCommit, step = 0.1, suffix = 'mm', min,
}: {
  label: string
  value: number
  onCommit: (v: number) => void
  step?: number
  suffix?: string
  min?: number
}) {
  return (
    <label className="flex flex-col gap-1 text-sm flex-1 min-w-0">
      <span className="text-neutral-400 text-xs">{label}</span>
      <div className="flex items-center gap-1">
        <input
          key={value}
          type="number"
          step={step}
          min={min}
          defaultValue={Number(value.toFixed(3))}
          onBlur={e => commit(e.currentTarget.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(e.currentTarget.value) }}
          className={`${inputCls} w-full`}
        />
        <span className="text-xs text-neutral-500 w-5">{suffix}</span>
      </div>
    </label>
  )

  function commit(raw: string) {
    const v = Number(raw)
    if (Number.isFinite(v) && (min === undefined || v >= min) && v !== value) onCommit(v)
  }
}
