import { useEffect, useState } from 'react'
import { Button, Dialog, Field, Switch } from '@/components/ui'
import { LEVELS } from '@/engine/confidence'
import { streamOf } from '@/engine/log'
import { REQUIREMENT_TYPES, expectedText, precheck } from '@/engine/verify'
import { MODE_LABEL } from '@/lib/format'
import type { Confidence, FlightMode, Mission, Requirement, RequirementType } from '@/types'

/** Number input that lets the field be empty while typing instead of snapping to 0. */
export function NumberField({ value, onChange, min, max, step = 1, id, invalid }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; id?: string; invalid?: boolean }) {
  const [text, setText] = useState(String(value))
  useEffect(() => { setText((t) => (Number(t) === value && t !== '' ? t : Number.isNaN(value) ? '' : String(value))) }, [value])
  return <input id={id} type="number" inputMode="decimal" className="field tabular-nums" aria-invalid={invalid} value={text} min={min} max={max} step={step}
    onChange={(e) => { setText(e.target.value); onChange(e.target.value === '' ? NaN : Number(e.target.value)) }} />
}

const DEFAULTS: Partial<Record<RequirementType, Partial<Requirement>>> = {
  position_hold: { waypoint: 1, tolerance: 3, duration: 30 }, altitude_hold: { waypoint: 1, tolerance: 1, duration: 30 },
  waypoint_reached: { waypoint: 0, tolerance: 2, duration: 5 }, safe_response: { duration: 5 }, battery_reserve: { tolerance: 30 }, landing_accuracy: { tolerance: 3 },
}

export function RequirementEditor({ value, mission, isNew, onClose, onSave }: { value: Requirement | null; mission: Mission; isNew: boolean; onClose: () => void; onSave: (r: Requirement) => void }) {
  const [r, setR] = useState(value)
  useEffect(() => setR(value), [value])
  const meta = r && REQUIREMENT_TYPES[r.type]
  const set = (p: Partial<Requirement>) => setR((x) => (x ? { ...x, ...p } : x))
  const errors: string[] = []
  if (r && meta) {
    if (!r.name.trim()) errors.push('Enter a name.')
    if (meta.uses.includes('tolerance') && !(r.tolerance > 0)) errors.push(`${meta.toleranceLabel} must be above 0.`)
    if (r.type === 'battery_reserve' && r.tolerance > 100) errors.push('Minimum reserve cannot exceed 100%.')
    if (meta.uses.includes('duration') && !(r.duration > 0)) errors.push(`${meta.durationLabel} must be above 0.`)
  }
  const warn = r && !errors.length ? precheck(r, mission) : null
  return (
    <Dialog open={value != null} onClose={onClose} title={isNew ? 'Add requirement' : `Edit ${value?.id ?? ''}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={errors.length > 0} onClick={() => r && onSave({ ...r, name: r.name.trim() })}>Save requirement</Button></>}>
      {r && meta && (
        <div className="space-y-4">
          <Field label="Name"><input className="field" value={r.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Check">
            <select className="field" value={r.type} onChange={(e) => { const type = e.target.value as RequirementType; set({ type, ...DEFAULTS[type], ...(r.name === 'New requirement' ? { name: REQUIREMENT_TYPES[type].label } : {}) }) }}>
              {Object.entries(REQUIREMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {meta.uses.includes('waypoint') && (
              <Field label="Waypoint">
                <select className="field" value={r.waypoint} onChange={(e) => set({ waypoint: Number(e.target.value) })}>
                  {r.type === 'waypoint_reached' && <option value={0}>Every waypoint</option>}
                  {Array.from({ length: Math.max(mission.waypoints.length, r.waypoint) }, (_, i) => <option key={i} value={i + 1}>WP{i + 1}</option>)}
                </select>
              </Field>
            )}
            {meta.uses.includes('mode') && <Field label="Flight mode"><select className="field" value={r.mode} onChange={(e) => set({ mode: e.target.value as FlightMode })}>{Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
            {meta.uses.includes('level') && <Field label="Lowest acceptable level"><select className="field" value={r.level} onChange={(e) => set({ level: e.target.value as Confidence })}>{LEVELS.slice(0, 3).map((l) => <option key={l}>{l}</option>)}</select></Field>}
            {meta.uses.includes('tolerance') && <Field label={`${meta.toleranceLabel} (${meta.toleranceUnit})`}><NumberField value={r.tolerance} min={0} step={0.5} onChange={(tolerance) => set({ tolerance })} /></Field>}
            {meta.uses.includes('duration') && <Field label={`${meta.durationLabel} (s)`}><NumberField value={r.duration} min={0} onChange={(duration) => set({ duration })} /></Field>}
          </div>
          <Switch checked={r.confirmed} onChange={(confirmed) => set({ confirmed })} label="I checked these figures against the official rulebook" />
          <div className="rounded-[4px] border border-seam bg-well px-3.5 py-3 text-sm">
            {errors.length ? <ul className="text-crit">{errors.map((e) => <li key={e}>{e}</li>)}</ul> : <>
              <p><span className="text-dim">Passes when: </span>{expectedText(r)}.</p>
              <p className="mt-1"><span className="text-dim">Needs in the log: </span>{meta.streams.map((s) => streamOf(s).label.toLowerCase()).join(', ')}.</p>
              <p className="mt-1"><span className="text-dim">If any of that is missing: </span><span className="text-warn">Not verified</span>.</p>
              {warn && <p className="mt-2 text-warn">With the current mission: {warn}</p>}
            </>}
          </div>
        </div>
      )}
    </Dialog>
  )
}
