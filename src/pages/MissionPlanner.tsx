import { ArrowDown, ArrowUp, Download, FilePlus2, FolderOpen, Play, Save, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { NumberField } from '@/components/contract/RequirementEditor'
import { MissionMap } from '@/components/map/MissionMap'
import { Button, Dialog, Empty, Field, IconButton, PageHead, Panel, cx } from '@/components/ui'
import { SAMPLE_MISSION, emptyMission } from '@/data/mission'
import { SCENARIOS } from '@/data/scenarios'
import { precheck } from '@/engine/verify'
import { duration, metres } from '@/lib/format'
import { distance, routeLength } from '@/lib/geo'
import { useLive } from '@/store/hooks'
import { saveFile, useStore } from '@/store/useStore'
import type { Mission, Waypoint } from '@/types'

const MAX_WP = 20
const FIELDS: { key: 'alt' | 'speed' | 'hold' | 'radius'; label: string; min: number; max: number; step: number }[] = [
  { key: 'alt', label: 'Altitude (m)', min: 2, max: 120, step: 1 },
  { key: 'speed', label: 'Speed (m/s)', min: 1, max: 12, step: 0.5 },
  { key: 'hold', label: 'Hold (s)', min: 0, max: 180, step: 1 },
  { key: 'radius', label: 'Acceptance radius (m)', min: 0.5, max: 20, step: 0.5 },
]

function problems(m: Mission): string[] {
  const out: string[] = []
  if (!m.name.trim()) out.push('Give the mission a name.')
  if (!m.waypoints.length) out.push('Add at least one waypoint.')
  m.waypoints.forEach((w, i) => {
    if (!(Math.abs(w.lat) <= 90) || !(Math.abs(w.lon) <= 180)) out.push(`WP${i + 1}: enter a valid latitude and longitude.`)
    else if (distance(m.launch, w) > 800) out.push(`WP${i + 1} is ${metres(distance(m.launch, w))} from launch. The simulator covers up to 800 m.`)
    for (const f of FIELDS) if (!(w[f.key] >= f.min && w[f.key] <= f.max)) out.push(`WP${i + 1}: ${f.label.replace(/ \(.*/, '').toLowerCase()} must be ${f.min} to ${f.max}.`)
  })
  return out
}
const flightTime = (m: Mission) => m.waypoints.reduce((s, w, i) => s + distance(i ? m.waypoints[i - 1] : m.launch, w) / Math.max(0.5, w.speed) + 5 + w.hold, 0) + (m.waypoints.length ? distance(m.launch, m.waypoints.at(-1)!) / 6 + 40 : 0)

function isMission(d: unknown): d is Mission {
  const m = d as Mission
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  return !!m && typeof m.name === 'string' && n(m.launch?.lat) && n(m.launch?.lon) && Array.isArray(m.waypoints) && m.waypoints.length <= MAX_WP &&
    m.waypoints.every((w) => w && n(w.lat) && n(w.lon) && n(w.alt) && n(w.speed) && n(w.hold))
}

export function MissionPlanner() {
  const { draft, flown, saved, scenario, contract } = useStore()
  const { setDraft, saveDraft, deleteSaved, flyDraft, toast } = useStore.getState()
  const live = useLive()
  const navigate = useNavigate()
  const [sel, setSel] = useState<string | null>(draft.waypoints[0]?.id ?? null)
  const [fit, setFit] = useState(0)
  const [dialog, setDialog] = useState<'review' | 'load' | 'new' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const isFlown = draft === flown
  const issues = problems(draft)
  const wp = draft.waypoints.find((w) => w.id === sel) ?? null
  const patch = (p: Partial<Mission>) => setDraft({ ...draft, ...p, updatedAt: new Date().toISOString() })
  const setWps = (waypoints: Waypoint[]) => patch({ waypoints })
  const setWp = (id: string, p: Partial<Waypoint>) => setWps(draft.waypoints.map((w) => (w.id === id ? { ...w, ...p } : w)))
  const add = (p: { lat: number; lon: number }) => {
    if (draft.waypoints.length >= MAX_WP) return toast('warn', `Limit of ${MAX_WP} waypoints reached`, 'Remove one before adding another.')
    const last = draft.waypoints.at(-1)
    const w: Waypoint = { id: `wp-${Date.now()}`, lat: p.lat, lon: p.lon, alt: last?.alt ?? 20, speed: last?.speed ?? 6, hold: 6, radius: 2 }
    setWps([...draft.waypoints, w])
    setSel(w.id)
  }
  const move = (i: number, d: number) => {
    const a = [...draft.waypoints]
    ;[a[i], a[i + d]] = [a[i + d], a[i]]
    setWps(a)
  }
  const remove = (id: string) => { setWps(draft.waypoints.filter((w) => w.id !== id)); if (sel === id) setSel(null) }
  const open = (m: Mission) => { setDraft(m); setSel(m.waypoints[0]?.id ?? null); setFit((n) => n + 1); setDialog(null) }
  const importFile = async (f?: File) => {
    if (!f) return
    try {
      const m: unknown = JSON.parse(await f.text())
      if (!isMission(m)) throw new Error()
      open({ ...m, id: String(m.id || emptyMission().id), updatedAt: new Date().toISOString(), waypoints: m.waypoints.map((w, i) => ({ ...w, radius: w.radius || 2, id: `wp-${Date.now()}-${i}` })) })
      toast('good', 'Mission opened', m.name)
    } catch { toast('critical', 'Not a VEGAPilot mission file', 'Choose a .json file exported from this planner.') }
    if (file.current) file.current.value = ''
  }
  const conflicts = contract.map((r) => ({ r, why: precheck(r, draft) })).filter((c) => c.why)
  const stats = [['Waypoints', String(draft.waypoints.length)], ['Route', metres(routeLength(draft.launch, draft.waypoints))], ['Highest point', draft.waypoints.length ? `${Math.max(...draft.waypoints.map((w) => w.alt || 0))} m` : 'n/a'], ['Estimated time', draft.waypoints.length && !issues.length ? duration(flightTime(draft)) : 'n/a']]

  return (
    <>
      <PageHead title="Mission planner" actions={<>
        <Button onClick={() => setDialog('new')}><FilePlus2 size={15} />New</Button>
        <Button onClick={() => setDialog('load')}><FolderOpen size={15} />Open</Button>
        <Button onClick={saveDraft} disabled={issues.length > 0}><Save size={15} />Save</Button>
        <Button variant="primary" onClick={() => setDialog('review')} disabled={issues.length > 0}><Play size={15} />Review and simulate</Button>
      </>}>Click the map to add a waypoint and drag markers to move them. Missions run in the simulator only and nothing is uploaded to an aircraft.</PageHead>
      <div className="console lg:grid-cols-[minmax(0,1fr)_420px]">
        <MissionMap mission={draft} fitToken={`${draft.id}-${fit}`} onAdd={add} selected={sel} onSelect={setSel} onMove={(id, p) => setWp(id, p)} className="h-[420px] lg:h-[calc(100dvh-170px)] lg:min-h-[560px]"
          aircraft={isFlown ? live : null} done={isFlown ? live.done : 0} active={isFlown && live.armed ? live.target : undefined}
          overlay={<div className="rounded-[4px] bg-night/80 px-3 py-2 text-xs"><p className="text-sm font-bold">{draft.name || 'Untitled mission'}</p><p className="text-soft">{isFlown ? `In flight: ${live.done} of ${draft.waypoints.length} waypoints complete` : 'Edited. Simulate it to see it fly.'}</p></div>} />
        <div className="flex flex-col gap-px bg-seam">
          <Panel title="Mission" bodyClass="px-4 pb-4">
            <Field label="Mission name"><input className="field" value={draft.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} /></Field>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">{stats.map(([k, v]) => <div key={k} className="flex justify-between gap-2 border-b border-seam pb-1 text-sm"><dt className="text-dim">{k}</dt><dd className="font-bold tabular-nums">{v}</dd></div>)}</dl>
            {issues.length > 0 && draft.waypoints.length > 0 && <ul className="mt-3 space-y-1 text-sm text-warn" role="alert">{issues.slice(0, 4).map((x) => <li key={x} className="flex gap-2"><TriangleAlert size={15} className="mt-0.5 shrink-0" />{x}</li>)}</ul>}
          </Panel>
          <Panel title="Waypoints" aside="In flight order" bodyClass="pb-2">
            {draft.waypoints.length === 0 ? <Empty title="No waypoints yet" action={<Button onClick={() => open({ ...SAMPLE_MISSION })}>Load the sample mission</Button>}>Click anywhere on the map to place WP1.</Empty> : (
              <ol className="max-h-64 overflow-y-auto">
                {draft.waypoints.map((w, i) => (
                  <li key={w.id} className={cx('flex items-center gap-1 pr-2 pl-4', w.id === sel && 'bg-raised')}>
                    <button type="button" aria-pressed={w.id === sel} onClick={() => setSel(w.id)} className="flex min-w-0 flex-1 items-baseline gap-3 py-2 text-left text-sm"><b className={w.id === sel ? 'text-cyan' : ''}>WP{i + 1}</b><span className="truncate text-xs text-soft tabular-nums">{w.alt || '?'} m, {w.speed || '?'} m/s, hold {Number.isNaN(w.hold) ? '?' : w.hold} s</span></button>
                    <IconButton label={`Move WP${i + 1} earlier`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></IconButton>
                    <IconButton label={`Move WP${i + 1} later`} disabled={i === draft.waypoints.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></IconButton>
                    <IconButton label={`Remove WP${i + 1}`} onClick={() => remove(w.id)}><Trash2 size={15} /></IconButton>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          <Panel title={wp ? `WP${draft.waypoints.indexOf(wp) + 1} parameters` : 'Waypoint parameters'} className="flex-1">
            {wp ? (
              <div key={wp.id} className="grid grid-cols-2 gap-3">
                <Field label="Latitude"><NumberField value={+wp.lat.toFixed(6)} step={0.00001} onChange={(lat) => setWp(wp.id, { lat })} /></Field>
                <Field label="Longitude"><NumberField value={+wp.lon.toFixed(6)} step={0.00001} onChange={(lon) => setWp(wp.id, { lon })} /></Field>
                {FIELDS.map((f) => <Field key={f.key} label={f.label}><NumberField value={wp[f.key]} min={f.min} max={f.max} step={f.step} onChange={(v) => setWp(wp.id, { [f.key]: v })} /></Field>)}
                <p className="col-span-2 text-xs text-dim">Holds of 20 s or more are flown in position-hold mode.</p>
              </div>
            ) : <p className="text-sm text-soft">Select a waypoint to edit its position, altitude and hold.</p>}
          </Panel>
        </div>
      </div>

      <Dialog open={dialog === 'review'} onClose={() => setDialog(null)} title="Review before simulating"
        footer={<><Button onClick={() => setDialog(null)}>Keep editing</Button><Button variant="primary" onClick={() => { flyDraft(); setDialog(null); navigate('/') }}><Play size={15} />Start simulated flight</Button></>}>
        <p className="mb-3 text-lg font-bold">{draft.name}</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">{stats.map(([k, v]) => <div key={k}><dt className="text-xs text-dim">{k}</dt><dd className="font-bold tabular-nums">{v}</dd></div>)}</dl>
        <table className="mt-4 w-full text-left text-sm tabular-nums"><thead className="text-xs text-dim"><tr>{['Waypoint', 'Altitude', 'Speed', 'Hold', 'Leg'].map((h) => <th key={h} className="py-1 font-normal">{h}</th>)}</tr></thead>
          <tbody>{draft.waypoints.map((w, i) => <tr key={w.id} className="border-t border-seam"><td className="py-1.5 font-bold">WP{i + 1}</td><td>{w.alt} m</td><td>{w.speed} m/s</td><td>{w.hold} s</td><td>{metres(distance(i ? draft.waypoints[i - 1] : draft.launch, w))}</td></tr>)}</tbody></table>
        <p className="mt-4 text-sm"><span className="text-dim">Scenario: </span>{SCENARIOS[scenario].name}. {SCENARIOS[scenario].summary}</p>
        <div className={cx('mt-4 rounded-[4px] border px-3.5 py-3 text-sm', conflicts.length ? 'border-warn/50 bg-warn/8' : 'border-good/40 bg-good/8')}>
          {conflicts.length ? <><b className="text-warn">The contract does not fit this mission</b><ul className="mt-1 space-y-1 text-soft">{conflicts.map(({ r, why }) => <li key={r.id}>{r.id} {r.name}: {why}</li>)}</ul></> : <><b className="text-good">The contract fits this mission.</b><span className="text-soft"> Every waypoint requirement can be tested by this plan.</span></>}
        </div>
        <p className="mt-4 text-xs text-dim">This starts a simulation. No mission is uploaded and no aircraft command is sent.</p>
      </Dialog>

      <Dialog open={dialog === 'load'} onClose={() => setDialog(null)} title="Open a mission">
        <ul className="divide-y divide-seam">
          <li className="flex items-center gap-3 py-2.5"><div className="flex-1"><b className="text-sm">{SAMPLE_MISSION.name}</b><p className="text-xs text-dim">Sample, {SAMPLE_MISSION.waypoints.length} waypoints</p></div><Button small onClick={() => open(SAMPLE_MISSION)}>Open sample</Button></li>
          {saved.map((m) => <li key={m.id} className="flex items-center gap-2 py-2.5"><div className="min-w-0 flex-1"><b className="block truncate text-sm">{m.name}</b><p className="text-xs text-dim">{m.waypoints.length} waypoints, saved {new Date(m.updatedAt).toLocaleString()}</p></div><Button small onClick={() => open(m)}>Open</Button><IconButton label={`Delete ${m.name}`} onClick={() => deleteSaved(m.id)}><Trash2 size={15} /></IconButton></li>)}
        </ul>
        {saved.length === 0 && <p className="py-3 text-sm text-soft">Missions you save on this computer are listed here.</p>}
        <div className="mt-3 flex flex-wrap gap-2 border-t border-seam pt-4">
          <Button onClick={() => file.current?.click()}><Upload size={14} />Import from file</Button>
          <Button disabled={issues.length > 0} onClick={() => saveFile(`${draft.id}.json`, JSON.stringify(draft, null, 2))}><Download size={14} />Export current mission</Button>
          <input ref={file} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Mission file" onChange={(e) => void importFile(e.target.files?.[0])} />
        </div>
      </Dialog>

      <Dialog open={dialog === 'new'} onClose={() => setDialog(null)} title="Start a new mission?" width="max-w-md"
        footer={<><Button onClick={() => setDialog(null)}>Keep this one</Button><Button variant="primary" onClick={() => open(emptyMission())}>Start new mission</Button></>}>
        <p className="text-sm text-soft">The map will be cleared. Save “{draft.name}” first if you want to keep your changes.</p>
      </Dialog>
    </>
  )
}
