import { CircleCheck, CircleDashed, OctagonX, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Dialog, Field, IconButton, PageHead, Panel, cx } from '@/components/ui'
import { bomStatus, compliance, type Compliance } from '@/data/hardware'
import { useStore } from '@/store/useStore'
import type { ComponentRecord } from '@/types'

const TONE: Record<Compliance, { color: string; label: string; icon: typeof CircleCheck }> = {
  compliant: { color: 'var(--color-good)', label: 'Compliant', icon: CircleCheck },
  incomplete: { color: 'var(--color-warn)', label: 'Evidence incomplete', icon: CircleDashed },
  noncompliant: { color: 'var(--color-crit)', label: 'Not compliant', icon: OctagonX },
}

/** Where each component sits on a generic quadcopter, in schematic coordinates. */
const SPOT: Record<string, { x: number; y: number; lx: number; ly: number; anchor: 'start' | 'end' }> = {
  gnss: { x: 260, y: 142, lx: 150, ly: 40, anchor: 'end' },
  imu: { x: 234, y: 186, lx: 92, ly: 176, anchor: 'end' },
  aries: { x: 286, y: 186, lx: 428, ly: 176, anchor: 'start' },
  comms: { x: 288, y: 158, lx: 370, ly: 40, anchor: 'start' },
  power: { x: 260, y: 248, lx: 428, ly: 226, anchor: 'start' },
  esc: { x: 190, y: 270, lx: 92, ly: 226, anchor: 'end' },
  motors: { x: 140, y: 320, lx: 150, ly: 392, anchor: 'end' },
  airframe: { x: 334, y: 274, lx: 370, ly: 392, anchor: 'start' },
}

function Schematic({ items, sel, onSelect }: { items: ComponentRecord[]; sel: string | null; onSelect: (id: string) => void }) {
  return (
    <svg viewBox="-60 10 640 410" className="w-full" role="group" aria-label="Component positions on a standard multirotor, illustrative">
      <g stroke="#2c4369" fill="none">
        <path d="M140 80l240 240M380 80L140 320" strokeWidth="15" stroke="#152744" strokeLinecap="round" />
        {[[140, 80], [380, 80], [140, 320], [380, 320]].map(([x, y]) => <g key={`${x}${y}`}><circle cx={x} cy={y} r="56" strokeDasharray="3 6" /><circle cx={x} cy={y} r="15" fill="#152744" /></g>)}
        <rect x="216" y="132" width="88" height="136" rx="14" fill="#0f1e38" />
        <rect x="234" y="174" width="52" height="44" rx="4" fill="#17305a" stroke="#4a90ff" />
        <rect x="236" y="234" width="48" height="26" rx="3" fill="#152744" />
        <path d="M260 112l-9 13h18z" fill="#35d0e6" stroke="none" />
      </g>
      <text x="260" y="201" textAnchor="middle" fontSize="12" fontWeight="700" fill="#e8eef8">VEGA</text>
      {items.filter((c) => SPOT[c.id]).map((c) => {
        const s = SPOT[c.id]
        const t = TONE[compliance(c).status]
        const on = c.id === sel
        const bend = s.anchor === 'end' ? s.lx + 26 : s.lx - 26
        return (
          <g key={c.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`${c.slot}: ${t.label}`} onClick={() => onSelect(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(c.id) } }} className="cursor-pointer outline-offset-4">
            <path d={`M${s.lx} ${s.ly}H${bend}L${s.x} ${s.y}`} fill="none" stroke={on ? '#e8eef8' : t.color} strokeWidth={on ? 2 : 1.2} strokeDasharray={compliance(c).status === 'incomplete' ? '4 4' : undefined} />
            <circle cx={s.x} cy={s.y} r={on ? 6.5 : 5} fill={t.color} stroke="#0b1526" strokeWidth="2" />
            <rect x={s.anchor === 'end' ? s.lx - 152 : s.lx - 4} y={s.ly - 22} width="156" height="42" rx="4" fill={on ? '#11203a' : 'transparent'} />
            <text x={s.lx + (s.anchor === 'end' ? -6 : 6)} y={s.ly - 4} textAnchor={s.anchor} fontSize="13" fontWeight="700" fill="#e8eef8">{c.slot === 'Battery and power system' ? 'Battery and power' : c.slot === 'Communication module' ? 'Communication' : c.slot}</text>
            <text x={s.lx + (s.anchor === 'end' ? -6 : 6)} y={s.ly + 12} textAnchor={s.anchor} fontSize="11.500" fill={t.color}>{t.label}</text>
          </g>
        )
      })}
    </svg>
  )
}

const FIELDS: { key: 'make' | 'model' | 'manufacturer' | 'country' | 'supplier'; label: string }[] = [
  { key: 'make', label: 'Make' }, { key: 'model', label: 'Model or part number' }, { key: 'manufacturer', label: 'Manufacturer' }, { key: 'country', label: 'Country of origin' }, { key: 'supplier', label: 'Supplier' },
]
const Blank = () => <span className="text-xs whitespace-nowrap text-dim">Awaiting record</span>

function Editor({ value, isNew, onClose, onSave }: { value: ComponentRecord | null; isNew: boolean; onClose: () => void; onSave: (c: ComponentRecord) => void }) {
  const [c, setC] = useState(value)
  useEffect(() => setC(value), [value])
  const set = (p: Partial<ComponentRecord>) => setC((x) => (x ? { ...x, ...p } : x))
  const res = c && compliance(c)
  return (
    <Dialog open={value != null} onClose={onClose} title={isNew ? 'Add component record' : `Edit ${value?.slot ?? ''}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!c?.slot.trim()} onClick={() => c && onSave({ ...c, slot: c.slot.trim() })}>Save record</Button></>}>
      {c && res && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Component"><input className="field" value={c.slot} maxLength={40} onChange={(e) => set({ slot: e.target.value })} /></Field>
            <Field label="Function"><input className="field" value={c.role} maxLength={90} onChange={(e) => set({ role: e.target.value })} /></Field>
            {FIELDS.map((f) => <Field key={f.key} label={f.label}><input className="field" value={c[f.key]} maxLength={60} placeholder="Leave blank until verified" onChange={(e) => set({ [f.key]: e.target.value })} /></Field>)}
            <Field label="Supporting documents"><select className="field" value={c.documents} onChange={(e) => set({ documents: e.target.value as ComponentRecord['documents'] })}>{['Not received', 'Requested', 'Received'].map((o) => <option key={o}>{o}</option>)}</select></Field>
            <Field label="Organiser component list"><select className="field" value={c.organiserListed} onChange={(e) => set({ organiserListed: e.target.value as ComponentRecord['organiserListed'] })}><option value="Unknown">Not checked</option><option>Listed</option><option>Not listed</option></select></Field>
          </div>
          <Field label="Note"><input className="field" value={c.note} maxLength={140} onChange={(e) => set({ note: e.target.value })} /></Field>
          <p className="rounded-[4px] border border-seam bg-well px-3.5 py-3 text-sm"><b style={{ color: TONE[res.status].color }}>{TONE[res.status].label}.</b> <span className="text-soft">{res.reason}</span></p>
        </div>
      )}
    </Dialog>
  )
}

export function Hardware() {
  const components = useStore((s) => s.components)
  const { upsertComponent, removeComponent, resetComponents, toast } = useStore.getState()
  const [sel, setSel] = useState<string | null>('aries')
  const [edit, setEdit] = useState<{ c: ComponentRecord; isNew: boolean } | null>(null)
  const count = (s: Compliance) => components.filter((c) => compliance(c).status === s).length
  const cur = components.find((c) => c.id === sel)
  const blank = (): ComponentRecord => ({ id: `c-${Date.now()}`, slot: '', role: '', make: '', model: '', manufacturer: '', country: '', supplier: '', documents: 'Not received', organiserListed: 'Unknown', note: '' })
  const fields = components.reduce((n, c) => n + bomStatus(c).filled, 0)
  const res = cur && compliance(cur)
  return (
    <>
      <PageHead title="Indigenous hardware trust map" actions={<><Button onClick={() => { resetComponents(); toast('info', 'Placeholder records restored') }}><RotateCcw size={14} />Restore placeholders</Button><Button variant="primary" onClick={() => setEdit({ c: blank(), isNew: true })}><Plus size={15} />Add component</Button></>}>
        One traceable record per component. These are placeholders: nothing is marked compliant until its make, model, manufacturer, origin, supplier and documents are all on file.
      </PageHead>
      <div className="console lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="stack">
          <Panel title="Component positions" aside="Illustrative top view, standard multirotor" bodyClass="px-2 pb-3"><Schematic items={components} sel={sel} onSelect={setSel} /></Panel>
          <Panel title="Rules applied"><ul className="list-disc space-y-1 pl-4 text-xs text-soft"><li>No component inside the autopilot may be of Chinese origin.</li><li>ARIES v3 is the only processor for autopilot functions.</li><li>Only components on the organiser list may be used.</li><li>The rule reaches down to resistors, connectors and PCB assemblies, so add those records too.</li></ul><p className="mt-2 text-xs text-dim">NIDAR VEGAPilot brief, sections 3, 5 and 11.</p></Panel>
        </div>
        <div className="stack">
          <Panel title="Compliance status">
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-[2px]" aria-hidden>{(['compliant', 'incomplete', 'noncompliant'] as const).map((s) => count(s) > 0 && <span key={s} className={s === 'incomplete' ? 'hatch border border-warn/60' : ''} style={{ flex: count(s), background: s === 'incomplete' ? undefined : TONE[s].color }} />)}</div>
            <dl className="mt-3 grid grid-cols-3 gap-3">{(['compliant', 'incomplete', 'noncompliant'] as const).map((s) => { const I = TONE[s].icon; return <div key={s}><dd className="text-2xl leading-none font-bold tabular-nums">{count(s)}</dd><dt className="mt-1 flex items-center gap-1 text-xs text-soft"><I size={13} style={{ color: TONE[s].color }} />{TONE[s].label}</dt></div> })}</dl>
            <p className="mt-3 text-xs text-dim">{fields} of {components.length * 5} bill-of-materials fields filled.</p>
          </Panel>
          <Panel title={cur?.slot ?? 'Select a component'} aside={cur && <Button small onClick={() => setEdit({ c: cur, isNew: false })}><Pencil size={13} />Edit record</Button>}>
            {cur && res ? <>
              <p className="text-sm text-soft">{cur.role}</p>
              <dl className="mt-3 text-sm">{[...FIELDS.map((f) => [f.label, cur[f.key]]), ['Documents', cur.documents], ['Organiser list', cur.organiserListed === 'Unknown' ? 'Not checked' : cur.organiserListed]].map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-seam py-1.5"><dt className="text-dim">{k}</dt><dd className="text-right font-bold">{v || <Blank />}</dd></div>)}</dl>
              <p className="mt-3 text-sm"><b style={{ color: TONE[res.status].color }}>{TONE[res.status].label}.</b> <span className="text-soft">{res.reason}</span></p>
              {cur.note && <p className="mt-1 text-xs text-dim">{cur.note}</p>}
            </> : <p className="text-sm text-soft">Choose a component on the drawing or in the table.</p>}
          </Panel>
        </div>
      </div>
      <Panel title="Bill of materials" aside={`${components.length} records`} className="border-b border-seam">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-sm">
            <thead className="text-xs text-dim"><tr>{['Component', 'Make', 'Model', 'Manufacturer', 'Country of origin', 'Supplier', 'Documents', 'BOM', 'Compliance', ''].map((h, i) => <th key={i} className="py-2 pr-4 font-normal">{h}</th>)}</tr></thead>
            <tbody>{components.map((c) => {
              const r = compliance(c), b = bomStatus(c), T = TONE[r.status]
              return (
                <tr key={c.id} className={cx('border-t border-seam', c.id === sel && 'bg-raised')}>
                  <td className="py-2 pr-4 pl-1"><button type="button" onClick={() => setSel(c.id)} className="text-left font-bold whitespace-nowrap hover:text-electric">{c.slot}</button></td>
                  {FIELDS.map((f) => <td key={f.key} className="pr-4">{c[f.key] || <Blank />}</td>)}
                  <td className={cx('pr-4', c.documents === 'Received' ? 'text-good' : 'text-soft', 'whitespace-nowrap')}>{c.documents}</td>
                  <td className="pr-4 whitespace-nowrap tabular-nums">{b.filled} of {b.total}</td>
                  <td className="pr-4 whitespace-nowrap" title={r.reason}><span className="inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: T.color }}><T.icon size={14} />{T.label}</span></td>
                  <td className="whitespace-nowrap"><IconButton label={`Edit ${c.slot}`} onClick={() => setEdit({ c, isNew: false })}><Pencil size={15} /></IconButton>{!SPOT[c.id] && <IconButton label={`Remove ${c.slot}`} onClick={() => removeComponent(c.id)}><Trash2 size={15} /></IconButton>}</td>
                </tr>)
            })}</tbody>
          </table>
        </div>
      </Panel>
      <Editor value={edit?.c ?? null} isNew={edit?.isNew ?? false} onClose={() => setEdit(null)} onSave={(c) => { upsertComponent(c); setSel(c.id); setEdit(null); toast('good', 'Record saved', c.slot) }} />
    </>
  )
}
