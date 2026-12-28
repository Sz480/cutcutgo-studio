// Panel sections for editable objects: shape parameters and text.
import { useEffect, useRef, useState } from 'react'
import type { DocObject, ObjectSource } from '../doc/document'
import { MAX_SIDES, MIN_SIDES, SHAPE_LABEL, naturalAspect, type ShapeSpec } from '../design/shapes'
import { SINGLE_LINE_FONTS, fontKey, type FontInfo, type FontRef } from '../design/fonts'
import type { TextAlign, TextSpec } from '../design/text'
import { NumberField, Section, Segmented, inputCls } from './ui'
import { UNITS, type Unit } from '../view/units'

export interface SourceHandlers {
  /** New parameters; record=false for live typing (one undo step via onBeginEdit). */
  onSource: (id: string, source: ObjectSource, record?: boolean) => void
  onBeginEdit: () => void
}

interface Props extends SourceHandlers {
  obj: DocObject
  unit: Unit
  tool: 'pen' | 'blade'
  outlineFonts: FontInfo[]
}

export function SourceProps(props: Props) {
  const s = props.obj.source
  if (!s) return null
  return s.type === 'shape'
    ? <ShapeProps {...props} shape={s.shape} />
    : <TextProps {...props} text={s.text} />
}

function useFields(unit: Unit) {
  const u = UNITS[unit]
  return {
    f: (mm: number) => Number((mm / u.mmPerField).toFixed(u.fieldDecimals)),
    mm: (v: number) => v * u.mmPerField,
    fieldProps: { step: u.fieldStep, suffix: u.fieldSuffix },
  }
}

// ── shapes ───────────────────────────────────────────────────────────────────

function ShapeProps({ obj, unit, shape, onSource }: Props & { shape: ShapeSpec }) {
  const { f, mm, fieldProps } = useFields(unit)
  const k = obj.scale       // fields show the real size on the mat
  const set = (p: Partial<ShapeSpec>) => onSource(obj.id, { type: 'shape', shape: { ...shape, ...p } })
  const isRadial = shape.kind === 'polygon' || shape.kind === 'star'
  // changing corners/points keeps the width and makes the shape undistorted again
  const setRadial = (p: Partial<ShapeSpec>) => {
    const next = { ...shape, ...p }
    set({ ...p, h: next.w * naturalAspect(next) })
  }
  return (
    <Section title={`Form: ${SHAPE_LABEL[shape.kind]}`}>
      {shape.kind === 'line' ? (
        <NumberField label="Länge" value={f(shape.w * k)} min={0.01} {...fieldProps} onCommit={v => set({ w: mm(v) / k })} />
      ) : (
        <div className="flex gap-2">
          <NumberField label="Breite" value={f(shape.w * k)} min={0.01} {...fieldProps} onCommit={v => set({ w: mm(v) / k })} />
          <NumberField label="Höhe" value={f(shape.h * k)} min={0.01} {...fieldProps} onCommit={v => set({ h: mm(v) / k })} />
        </div>
      )}
      {shape.kind === 'rect' && (
        <NumberField label="Eckenradius" value={f((shape.radius ?? 0) * k)} min={0} {...fieldProps}
          onCommit={v => set({ radius: mm(v) / k })} />
      )}
      {isRadial && (
        <div className="flex gap-2">
          <NumberField label={shape.kind === 'star' ? 'Zacken' : 'Ecken'} value={shape.sides ?? 5} step={1} suffix=""
            min={MIN_SIDES} onCommit={v => setRadial({ sides: Math.min(MAX_SIDES, Math.round(v)) })} />
          {shape.kind === 'star' && (
            <NumberField label="Innenradius" value={Math.round((shape.inner ?? 0.45) * 100)} step={5} suffix="%" min={10}
              onCommit={v => setRadial({ inner: Math.min(95, v) / 100 })} />
          )}
        </div>
      )}
      {(isRadial || shape.kind === 'ellipse') && Math.abs(shape.h - (isRadial ? shape.w * naturalAspect(shape) : shape.w)) > 0.01 && (
        <button className="self-start text-xs text-blue-400 hover:text-blue-300"
          onClick={() => set({ h: isRadial ? shape.w * naturalAspect(shape) : shape.w })}>
          Unverzerrt machen
        </button>
      )}
    </Section>
  )
}

// ── text ─────────────────────────────────────────────────────────────────────

function TextProps({ obj, unit, tool, outlineFonts, text, onSource, onBeginEdit }: Props & { text: TextSpec }) {
  const { f, mm, fieldProps } = useFields(unit)
  const k = obj.scale
  const set = (p: Partial<TextSpec>, record = true) => onSource(obj.id, { type: 'text', text: { ...text, ...p } }, record)

  // Typing: local value, live update without undo steps; one undo step per editing session.
  const [value, setValue] = useState(text.text)
  const editing = useRef(false)
  const checkpointDone = useRef(false)
  useEffect(() => { if (!editing.current) setValue(text.text) }, [text.text, obj.id])

  const fontLabel = (ref: FontRef) =>
    [...SINGLE_LINE_FONTS, ...outlineFonts].find(x => fontKey(x) === fontKey(ref))?.label
  const known = fontLabel(text.font)
  const allFonts = new Map([...SINGLE_LINE_FONTS, ...outlineFonts].map(x => [fontKey(x), x]))

  return (
    <Section title="Text">
      <textarea
        value={value}
        rows={Math.min(6, Math.max(2, value.split('\n').length))}
        onFocus={() => { editing.current = true; checkpointDone.current = false }}
        onBlur={() => { editing.current = false }}
        onChange={e => {
          if (!checkpointDone.current) { onBeginEdit(); checkpointDone.current = true }
          setValue(e.target.value)
          set({ text: e.target.value }, false)
        }}
        className={`${inputCls} resize-y`}
        aria-label="Text"
        placeholder="Text eingeben"
      />
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-neutral-400 text-xs">Schrift</span>
        <select
          value={fontKey(text.font)}
          onChange={e => { const fi = allFonts.get(e.target.value); if (fi) set({ font: { kind: fi.kind, id: fi.id } }) }}
          className={inputCls}
        >
          {!known && <option value={fontKey(text.font)}>{text.font.id} (nicht installiert)</option>}
          <optgroup label="Einlinienschrift (Stift)">
            {SINGLE_LINE_FONTS.map(x => <option key={fontKey(x)} value={fontKey(x)}>{x.label}</option>)}
          </optgroup>
          {outlineFonts.length > 0 && (
            <optgroup label="Umrissschrift (Messer)">
              {outlineFonts.map(x => <option key={fontKey(x)} value={fontKey(x)}>{x.label}</option>)}
            </optgroup>
          )}
        </select>
      </label>
      {tool === 'blade' && text.font.kind === 'single' && (
        <p className="text-xs text-amber-400">
          Einlinienschrift ist für den Stift gedacht. Beim Schneiden würden nur einzelne Schnitte entstehen – zum Ausschneiden eine Umrissschrift wählen.
        </p>
      )}
      {tool === 'pen' && text.font.kind === 'outline' && (
        <p className="text-xs text-neutral-400">Umrissschrift: Der Stift zeichnet den Rand jedes Buchstabens nach.</p>
      )}
      <div className="flex gap-2">
        <NumberField label="Höhe (Großbuchst.)" value={f(text.size * k)} min={0.01} {...fieldProps}
          onCommit={v => set({ size: mm(v) / k })} />
        <NumberField label="Zeichenabstand" value={f(text.spacing * k)} {...fieldProps}
          onCommit={v => set({ spacing: mm(v) / k })} />
      </div>
      <div className="flex gap-2 items-end">
        <NumberField label="Zeilenabstand" value={Math.round(text.lineHeight * 100) / 100} step={0.1} suffix="×" min={0.5}
          onCommit={v => set({ lineHeight: v })} />
        <div className="flex-1">
          <span className="text-neutral-400 text-xs">Ausrichtung</span>
          <Segmented<TextAlign> value={text.align} onChange={v => set({ align: v })}
            options={[{ value: 'left', label: 'Links' }, { value: 'center', label: 'Mitte' }, { value: 'right', label: 'Rechts' }]} />
        </div>
      </div>
    </Section>
  )
}
