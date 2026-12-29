import { place, unionBox, type DocObject, type ObjectPatch } from '../doc/document'
import { NumberField, Section, btnCls, inputCls } from './ui'
import { CUT_WIDTH_MM, UNITS, type Unit } from '../view/units'
import { SourceProps, type SourceHandlers } from './SourceProps'
import type { FontInfo } from '../design/fonts'

interface Props extends SourceHandlers {
  objects: DocObject[]
  selected: string[]
  matWidthMm: number
  matHeightMm: number
  unit: Unit
  onUpdate: (patches: Record<string, ObjectPatch>) => void
  onSelect: (ids: string[]) => void
  onDuplicate: () => void
  onDelete: () => void
  onReorder: (id: string, delta: number) => void
  tool: 'pen' | 'blade'
  outlineFonts: FontInfo[]
}

const smallBtn = `${btnCls} bg-neutral-700 hover:bg-neutral-600`

/** Tab "Design": properties of the selection and the object list. */
export function DesignPanel(props: Props) {
  const { objects, selected } = props
  if (objects.length === 0) {
    return <p className="text-sm text-neutral-400">Noch kein Design. Füge links eine Form oder einen Text hinzu oder öffne eine SVG- oder Bilddatei – mehrere Objekte landen nebeneinander auf der Matte.</p>
  }
  const sel = objects.filter(o => selected.includes(o.id))
  return (
    <div className="flex flex-col gap-5">
      {sel.length === 1 && <SingleProps {...props} obj={sel[0]} />}
      {sel.length > 1 && <MultiProps {...props} sel={sel} />}
      {sel.length === 0 && <p className="text-sm text-neutral-400">Klicke ein Objekt an, um es zu bearbeiten.</p>}
      <ObjectList {...props} />
    </div>
  )
}

function useUnit(unit: Unit) {
  const u = UNITS[unit]
  return {
    f: (mm: number) => Number((mm / u.mmPerField).toFixed(u.fieldDecimals)),
    mm: (v: number) => v * u.mmPerField,
    fieldProps: { step: u.fieldStep, suffix: u.fieldSuffix },
    margin: unit === 'in' ? 6.35 : 10,   // 1/4 inch or 1 cm from the corner
  }
}

function SingleProps(props: Props & { obj: DocObject }) {
  const { obj, matWidthMm, matHeightMm, unit, onUpdate, onDuplicate, onDelete } = props
  const { f, mm, fieldProps, margin } = useUnit(unit)
  const box = place(obj).box
  const usableW = Math.min(matWidthMm, CUT_WIDTH_MM)
  const set = (p: ObjectPatch) => onUpdate({ [obj.id]: p })
  // Scaling keeps the top-left corner (x, y) in place.
  const setSize = (w: number, base: number) => base > 0 && set({ scale: obj.scale * (w / base) })
  // Turning keeps the centre in place.
  const rotate = (deg: number) => {
    const nb = place({ ...obj, rotation: deg }).box
    set({ rotation: deg, x: box.x + (box.w - nb.w) / 2, y: box.y + (box.h - nb.h) / 2 })
  }
  const fits = box.x >= -0.05 && box.y >= -0.05 && box.x + box.w <= usableW + 0.05 && box.y + box.h <= matHeightMm + 0.05

  return (
    <>
      <Section title="Objekt">
        <input
          key={obj.id + obj.name}
          defaultValue={obj.name}
          onBlur={e => e.currentTarget.value.trim() && e.currentTarget.value !== obj.name && set({ name: e.currentTarget.value.trim() })}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
          className={inputCls}
          aria-label="Name"
        />
        <div className="flex gap-2">
          <button className={`${smallBtn} flex-1`} onClick={onDuplicate} title="Strg+D">Duplizieren</button>
          <button className={`${btnCls} flex-1 bg-red-900/60 hover:bg-red-800`} onClick={onDelete} title="Entf">Löschen</button>
        </div>
      </Section>

      <SourceProps obj={obj} unit={unit} tool={props.tool} outlineFonts={props.outlineFonts}
        onSource={props.onSource} onBeginEdit={props.onBeginEdit} />

      <Section title="Position">
        <div className="flex gap-2">
          <NumberField label="X" value={f(box.x)} {...fieldProps} onCommit={v => set({ x: mm(v) })} />
          <NumberField label="Y" value={f(box.y)} {...fieldProps} onCommit={v => set({ y: mm(v) })} />
        </div>
        <div className="flex gap-2">
          <button className={`${smallBtn} flex-1`} onClick={() => set({ x: margin, y: margin })}>Oben links</button>
          <button className={`${smallBtn} flex-1`}
            onClick={() => set({ x: (usableW - box.w) / 2, y: (matHeightMm - box.h) / 2 })}>Zentrieren</button>
        </div>
      </Section>

      <Section title="Größe (proportional)">
        <div className="flex gap-2">
          <NumberField label="Breite" value={f(box.w)} min={0.001} {...fieldProps} onCommit={v => setSize(mm(v), box.w)} />
          <NumberField label="Höhe" value={f(box.h)} min={0.001} {...fieldProps} onCommit={v => setSize(mm(v), box.h)} />
        </div>
        <NumberField label="Skalierung" value={Math.round(obj.scale * 1000) / 10} step={1} suffix="%" min={5}
          onCommit={v => set({ scale: v / 100 })} />
        <div className="flex gap-2">
          <button className={`${smallBtn} flex-1`} onClick={() => set({ scale: 1 })}>Originalgröße</button>
          <button className={`${smallBtn} flex-1`}
            onClick={() => {
              const k = Math.min((usableW - 2 * margin) / box.w, (matHeightMm - 2 * margin) / box.h)
              set({ scale: obj.scale * k, x: margin, y: margin })
            }}>
            Auf Matte einpassen
          </button>
        </div>
      </Section>

      <Section title="Drehen">
        <div className="flex gap-2 items-end">
          <NumberField label="Winkel" value={Math.round(obj.rotation * 10) / 10} step={1} suffix="°"
            onCommit={v => rotate(v)} />
          <button className={smallBtn} title="90° gegen den Uhrzeigersinn" onClick={() => rotate(obj.rotation - 90)}>⟲ 90°</button>
          <button className={smallBtn} title="90° im Uhrzeigersinn" onClick={() => rotate(obj.rotation + 90)}>⟳ 90°</button>
        </div>
      </Section>

      {!fits && (
        <p className="text-xs text-amber-400">
          Das Objekt liegt teilweise außerhalb des nutzbaren Bereichs (11,5 in breit). Dieser Teil wird nicht gefahren.
        </p>
      )}
    </>
  )
}

function MultiProps({ sel, onUpdate, onDuplicate, onDelete }: Props & { sel: DocObject[] }) {
  const boxes = sel.map(o => place(o).box)
  const all = unionBox(boxes)!
  const align = (fn: (b: { x: number; y: number; w: number; h: number }) => ObjectPatch) => {
    const patches: Record<string, ObjectPatch> = {}
    sel.forEach((o, i) => { patches[o.id] = fn(boxes[i]) })
    onUpdate(patches)
  }
  return (
    <>
      <Section title={`${sel.length} Objekte ausgewählt`}>
        <div className="flex gap-2">
          <button className={`${smallBtn} flex-1`} onClick={onDuplicate}>Duplizieren</button>
          <button className={`${btnCls} flex-1 bg-red-900/60 hover:bg-red-800`} onClick={onDelete}>Löschen</button>
        </div>
      </Section>
      <Section title="Ausrichten">
        <div className="grid grid-cols-3 gap-2">
          <button className={smallBtn} onClick={() => align(() => ({ x: all.x }))}>Links</button>
          <button className={smallBtn} onClick={() => align(b => ({ x: all.x + (all.w - b.w) / 2 }))}>Mitte</button>
          <button className={smallBtn} onClick={() => align(b => ({ x: all.x + all.w - b.w }))}>Rechts</button>
          <button className={smallBtn} onClick={() => align(() => ({ y: all.y }))}>Oben</button>
          <button className={smallBtn} onClick={() => align(b => ({ y: all.y + (all.h - b.h) / 2 }))}>Mitte</button>
          <button className={smallBtn} onClick={() => align(b => ({ y: all.y + all.h - b.h }))}>Unten</button>
        </div>
      </Section>
    </>
  )
}

function ObjectList({ objects, selected, onSelect, onUpdate, onReorder }: Props) {
  // Top of the list = drawn last (on top), like layer lists elsewhere.
  const rows = [...objects].reverse()
  return (
    <Section title="Objekte">
      <ul className="flex flex-col rounded border border-neutral-800 divide-y divide-neutral-800">
        {rows.map(o => {
          const isSel = selected.includes(o.id)
          return (
            <li key={o.id}
              className={`flex items-center gap-1 px-2 py-1.5 text-sm cursor-pointer ${isSel ? 'bg-blue-600/20' : 'hover:bg-neutral-800'}`}
              onClick={e => onSelect(e.shiftKey || e.ctrlKey
                ? (isSel ? selected.filter(id => id !== o.id) : [...selected, o.id])
                : [o.id])}
            >
              <button
                className={`w-6 text-center ${o.visible ? 'text-neutral-300' : 'text-neutral-600'}`}
                title={o.visible ? 'Ausblenden (wird nicht gefahren)' : 'Einblenden'}
                aria-label={o.visible ? 'Ausblenden' : 'Einblenden'}
                onClick={e => { e.stopPropagation(); onUpdate({ [o.id]: { visible: !o.visible } }) }}
              >
                {o.visible ? '●' : '○'}
              </button>
              <span className={`flex-1 truncate ${o.visible ? '' : 'text-neutral-500 line-through'}`} title={o.name}>{o.name}</span>
              <button className="px-1 text-neutral-400 hover:text-neutral-50" title="Nach vorne"
                onClick={e => { e.stopPropagation(); onReorder(o.id, 1) }}>▲</button>
              <button className="px-1 text-neutral-400 hover:text-neutral-50" title="Nach hinten"
                onClick={e => { e.stopPropagation(); onReorder(o.id, -1) }}>▼</button>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
