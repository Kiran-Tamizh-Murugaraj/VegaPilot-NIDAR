import { ArrowRight, Download, FileUp, Pencil, Plus, RotateCcw, Trash2, TriangleAlert, X } from 'lucide-react'
import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EvidenceDetail } from '@/components/contract/EvidenceDetail'
import { EvidenceThread } from '@/components/contract/EvidenceThread'
import { RequirementEditor } from '@/components/contract/RequirementEditor'
import { ConfidenceRibbon, TimeAxis } from '@/components/instruments/ConfidenceRibbon'
import { Button, Dot, Empty, IconButton, Illustrative, PageHead, Panel, SEVERITY_COLOR, Segmented, VerdictIcon, VerdictTag, cx } from '@/components/ui'
import { newRequirement } from '@/data/contract'
import { LogFormatError, STREAMS, coverage, parseLog, streamOf, toCsv, toJson } from '@/engine/log'
import { REQUIREMENT_TYPES, expectedText, precheck, toleranceText } from '@/engine/verify'
import { VERDICT_LABEL, clock } from '@/lib/format'
import { useVerification } from '@/store/hooks'
import { saveFile, useStore } from '@/store/useStore'
import type { Requirement } from '@/types'

type Stage = 'define' | 'collect' | 'verify'

function Pipeline({ stage, setStage }: { stage: Stage; setStage: (s: Stage) => void }) {
  const { ready, counts, log } = useVerification()
  const n = useStore((s) => s.contract.length)
  const received = useStore((s) => Math.min(s.flight.samples.length, Math.floor(s.t * 2) + 1))
  const total = log.samples.length
  const steps = [
    { id: 'define' as const, when: 'Before flight', title: 'Mission requirement', value: `${n} requirement${n === 1 ? '' : 's'} defined`, on: n > 0 },
    { id: 'collect' as const, when: 'During flight', title: 'Flight data', value: ready ? `${total} records in the log` : `${received} of ${total} records`, on: received > 1 || ready },
    { id: 'verify' as const, when: 'After flight', title: 'Verification', value: ready ? `${counts.passed} passed, ${counts.failed} failed, ${counts.unverified} not verified` : 'Waiting for the full log', on: ready },
  ]
  const cls = 'group relative flex-1 bg-hull px-5 py-4 text-left'
  const arrow = <ArrowRight size={18} aria-hidden className="absolute top-1/2 -right-[13px] z-10 hidden -translate-y-1/2 rounded-full border border-edge bg-raised p-0.5 text-soft lg:block" style={{ width: 26, height: 26 }} />
  return (
    <div className="flex flex-col gap-px border-y border-seam bg-seam sm:flex-row" role="group" aria-label="Contract stages">
      {steps.map((s) => (
        <button key={s.id} type="button" aria-pressed={stage === s.id} onClick={() => setStage(s.id)} className={cx(cls, stage === s.id ? '!bg-raised' : 'hover:bg-raised/60')}>
          <span className={cx('absolute inset-x-0 top-0 h-[3px]', stage === s.id ? 'bg-electric' : s.on ? 'bg-electric/30' : 'bg-transparent')} />
          <span className="block text-xs text-dim">{s.when}</span>
          <span className="block text-lg font-bold">{s.title}</span>
          <span className="block text-sm text-soft tabular-nums">{s.value}</span>
          {arrow}
        </button>
      ))}
      <Link to="/reports" className={cx(cls, 'hover:bg-raised/60')}>
        <span className={cx('absolute inset-x-0 top-0 h-[3px]', ready && 'bg-electric/30')} />
        <span className="block text-xs text-dim">Result</span>
        <span className="block text-lg font-bold">Evidence report</span>
        <span className="block text-sm text-soft">{ready ? 'Ready to generate' : 'Follows verification'}</span>
      </Link>
    </div>
  )
}

function Define() {
  const contract = useStore((s) => s.contract)
  const mission = useStore((s) => s.flown)
  const { setContract, resetContract, toast } = useStore.getState()
  const [edit, setEdit] = useState<{ r: Requirement; isNew: boolean } | null>(null)
  const add = () => {
    const n = Math.max(0, ...contract.map((c) => Number(c.id.replace(/\D/g, '')) || 0)) + 1
    setEdit({ r: newRequirement(`R-${String(n).padStart(2, '0')}`), isNew: true })
  }
  return (
    <Panel title="Requirements and acceptance criteria" aside={<div className="flex gap-2"><Button small onClick={resetContract}><RotateCcw size={13} />Restore sample contract</Button><Button small variant="primary" onClick={add}><Plus size={14} />Add requirement</Button></div>}>
      <p className="mb-3 max-w-[80ch] text-sm text-soft">Agree what counts as success before the aircraft flies. The tolerances here are illustrative and stay marked until someone confirms them against the official rulebook.</p>
      {contract.length === 0 ? <Empty title="No requirements yet" action={<Button variant="primary" onClick={add}>Add requirement</Button>}>A contract needs at least one requirement before a flight can be verified.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="text-xs text-dim"><tr>{['ID', 'Requirement', 'Expected value', 'Tolerance', 'Required fields', 'Acceptance', ''].map((h, i) => <th key={i} className="py-2 pr-4 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {contract.map((r) => {
                const warn = precheck(r, mission)
                return (
                  <tr key={r.id} className="border-t border-seam align-top">
                    <td className="py-2.5 pr-4 whitespace-nowrap text-dim">{r.id}</td>
                    <td className="py-2.5 pr-4"><b>{r.name}</b><span className="block text-xs text-dim">{REQUIREMENT_TYPES[r.type].method}</span>{warn && <span className="mt-1 flex items-start gap-1.5 text-xs text-warn"><TriangleAlert size={13} className="mt-0.5 shrink-0" />{warn}</span>}</td>
                    <td className="py-2.5 pr-4">{expectedText(r)}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{toleranceText(r)}</td>
                    <td className="py-2.5 pr-4 text-soft">{REQUIREMENT_TYPES[r.type].streams.map((s) => streamOf(s).label).join(', ')}</td>
                    <td className="py-2.5 pr-4">{r.confirmed ? <span className="text-xs text-good">Rulebook checked</span> : <Illustrative />}</td>
                    <td className="py-1.5 whitespace-nowrap">
                      <IconButton label={`Edit ${r.id}`} onClick={() => setEdit({ r, isNew: false })}><Pencil size={15} /></IconButton>
                      <IconButton label={`Remove ${r.id}`} onClick={() => { setContract(contract.filter((x) => x.id !== r.id)); toast('info', `${r.id} removed`, 'Use Restore sample contract to bring the original set back.') }}><Trash2 size={15} /></IconButton>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <RequirementEditor value={edit?.r ?? null} isNew={edit?.isNew ?? false} mission={mission} onClose={() => setEdit(null)}
        onSave={(r) => { setContract(edit?.isNew ? [...contract, r] : contract.map((x) => (x.id === r.id ? r : x))); setEdit(null) }} />
    </Panel>
  )
}

function Upload() {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const upload = useStore((s) => s.upload)
  const recorded = useStore((s) => s.recorded)
  const missionId = useStore((s) => s.flown.id)
  const { setUpload, toast } = useStore.getState()
  const take = async (f: File | undefined) => {
    if (!f) return
    setError(null)
    if (f.size > 25_000_000) return setError('This file is larger than 25 MB. Export a shorter log or fewer fields.')
    setBusy(true)
    try {
      const log = parseLog(f.name, await f.text())
      setUpload(log)
      toast('good', 'Flight log loaded', `${log.samples.length} records from ${f.name}.`)
    } catch (e) {
      setError(e instanceof LogFormatError ? e.message : 'The file could not be read. Check that it is a text export and retry.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]) }
  return (
    <Panel title="Verify another flight log" bodyClass="px-4 pb-4 space-y-3">
      <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={cx('flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[4px] border border-dashed px-4 py-4', over ? 'border-electric bg-raised' : 'border-edge bg-well')}>
        <FileUp size={22} className="text-electric" aria-hidden />
        <div className="min-w-40 flex-1"><p className="text-sm font-bold">{busy ? 'Reading the log' : 'Drop a JSON or CSV log here'}</p><p className="text-xs text-soft">Checked against the current contract and mission plan. The file stays in this browser.</p></div>
        <Button disabled={busy} onClick={() => input.current?.click()}>Choose file</Button>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Flight log file" onChange={(e) => void take(e.target.files?.[0])} />
      </div>
      {error && <p role="alert" className="flex items-start gap-2 rounded-[4px] border border-crit/50 bg-crit/10 px-3 py-2.5 text-sm"><TriangleAlert size={16} className="mt-0.5 shrink-0 text-crit" />{error}</p>}
      {upload && <div className="flex items-center gap-3 rounded-[4px] border border-edge bg-raised px-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate">In use: <b>{upload.label}</b></span><Button small onClick={() => setUpload(null)}><X size={13} />Use the simulated log</Button></div>}
      <div className="flex flex-wrap items-center gap-2 text-xs text-soft"><span>Sample from this scenario:</span>
        <Button small onClick={() => saveFile('vegapilot-sample-log.json', toJson(recorded, missionId))}><Download size={13} />JSON</Button>
        <Button small onClick={() => saveFile('vegapilot-sample-log.csv', toCsv(recorded), 'text/csv')}><Download size={13} />CSV</Button>
      </div>
    </Panel>
  )
}

function Collect() {
  const { log, ready } = useVerification()
  const upload = useStore((s) => s.upload)
  const second = useStore((s) => Math.floor(s.t))
  const cut = ready ? Infinity : second
  const shown = useMemo(() => (ready ? log : { ...log, samples: log.samples.filter((s) => s.t <= cut) }), [ready, log, cut])
  const dur = log.samples.at(-1)?.t || 1
  const lanes = useMemo(() => STREAMS.map((s) => ({ ...s, ...coverage(shown, s.id) })), [shown])
  const events = shown.events.filter((e) => e.t <= cut)
  const [kind, setKind] = useState('all')
  const list = events.filter((e) => kind === 'all' || (kind === 'mode' ? e.kind === 'mode' : kind === 'warn' ? e.severity === 'warn' || e.severity === 'critical' : e.kind === 'confidence' || e.kind === 'gnss'))
  const last = shown.samples.at(-1)
  return (
    <div className="console border-t-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel title={upload ? `Data in ${log.label}` : 'Data in the recorded log'} aside={ready ? `${log.samples.length} records` : 'Recording'}>
        <ul className="space-y-3">
          {lanes.map((l) => (
            <li key={l.id}>
              <div className="mb-1 flex justify-between gap-3 text-sm"><span>{l.label}<span className="ml-2 text-xs text-dim">{l.describes}</span></span><span className={cx('text-xs tabular-nums', l.ratio < 0.999 ? 'font-bold text-warn' : 'text-soft')}>{l.ratio === 0 ? 'Not recorded' : `${Math.round(l.ratio * 100)}% recorded`}</span></div>
              <div className="relative h-4 rounded-[2px] bg-well">{l.segments.map((s) => <span key={s.from} title={s.ok ? undefined : `Not recorded, ${clock(s.from)} to ${clock(s.to)}`} className={cx('absolute inset-y-0', s.ok ? 'bg-electric/55' : 'hatch border-x border-warn/60')} style={{ left: `${(s.from / dur) * 100}%`, width: `${((s.to - s.from) / dur) * 100}%` }} />)}</div>
            </li>
          ))}
          <li>
            <div className="mb-1 flex justify-between gap-3 text-sm"><span>Graded confidence<span className="ml-2 text-xs text-dim">Derived on the ground from navigation health</span></span></div>
            <ConfidenceRibbon samples={shown.samples} duration={dur} height={26} />
            <div className="mt-1"><TimeAxis duration={dur} /></div>
          </li>
        </ul>
        {log.notes.length > 0 && ready && <div className="mt-4 rounded-[4px] border border-warn/50 bg-warn/8 px-3.5 py-3 text-sm"><b className="text-warn">Evidence gaps</b><ul className="mt-1 list-disc pl-5 text-soft">{log.notes.map((n) => <li key={n}>{n}</li>)}</ul></div>}
      </Panel>
      <div className="stack">
        <Upload />
        <Panel title="Recorded events" aside={<Segmented small label="Filter events" value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'mode', label: 'Modes' }, { value: 'nav', label: 'Navigation' }, { value: 'warn', label: 'Warnings' }]} />} bodyClass="pb-2">
          <ul className="max-h-72 overflow-y-auto" tabIndex={0} aria-label="Recorded events">
            {list.length === 0 && <li className="px-4 py-4 text-sm text-soft">{kind === 'mode' && ready ? 'No mode-change records in this log.' : 'No records of this kind so far.'}</li>}
            {list.map((e) => <li key={e.id} className="flex gap-3 px-4 py-1.5 text-sm"><span className="w-16 shrink-0 text-xs leading-5 text-dim tabular-nums">{clock(e.t)}</span><Dot color={SEVERITY_COLOR[e.severity]} className="mt-1.5" /><span>{e.title}</span></li>)}
          </ul>
        </Panel>
        {last && !ready && <p className="bg-hull px-4 py-3 text-xs text-soft">Last record {clock(last.t)}. The log is read after flight and never feeds back into flight control.</p>}
      </div>
    </div>
  )
}

function Verify({ setOpen }: { setOpen: (id: string) => void }) {
  const { ready, results, counts, outcome, log } = useVerification()
  const finish = useStore((s) => s.finish)
  const [sel, setSel] = useState<string | null>(null)
  const [view, setView] = useState<'thread' | 'table'>('thread')
  if (!ready) {
    return <Panel><Empty title="The flight is still being recorded" action={<Button variant="primary" onClick={finish}>Finish the simulated flight and verify</Button>}>Verdicts are drawn from the complete log, after landing. Judging a partial log could pass a requirement that later fails.</Empty></Panel>
  }
  if (!results.length) return <Panel><Empty title="Nothing to verify">This contract has no requirements. Add one in the Mission requirement stage.</Empty></Panel>
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b border-seam bg-hull px-5 py-5">
        <div className="flex items-center gap-4">
          <VerdictIcon verdict={outcome.verdict} size={40} />
          <div><h2 className="text-xl font-bold">{outcome.text}</h2><p className="text-sm text-soft">{outcome.verdict === 'PASSED' ? 'Every requirement is supported by recorded evidence.' : outcome.verdict === 'FAILED' ? 'The log shows at least one requirement was not met.' : 'Some requirements lack enough evidence. They are not counted as passes.'}</p></div>
        </div>
        <div className="flex items-center gap-6">
          {(['PASSED', 'FAILED', 'NOT_VERIFIED'] as const).map((v, i) => <p key={v} className="text-center"><b className="block text-2xl leading-none tabular-nums">{[counts.passed, counts.failed, counts.unverified][i]}</b><span className="mt-1 inline-flex items-center gap-1 text-xs text-soft"><VerdictIcon verdict={v} size={12} />{VERDICT_LABEL[v]}</span></p>)}
        </div>
      </div>
      <Panel title={view === 'thread' ? 'Where each verdict comes from' : 'Verification table'} aside={<Segmented small label="View" value={view} onChange={setView} options={[{ value: 'thread', label: 'Evidence thread' }, { value: 'table', label: 'Table' }]} />} className="border-b border-seam" bodyClass="px-4 pb-5">
        {view === 'thread'
          ? <><p className="mb-4 text-sm text-soft">Point at a requirement to trace it to the log. Select it to open the records.</p><EvidenceThread results={results} log={log} selected={sel ?? results.find((r) => r.verdict !== 'PASSED')?.req.id ?? null} onSelect={setSel} onOpen={(id) => { setSel(id); setOpen(id) }} /></>
          : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left text-sm">
                <thead className="text-xs text-dim"><tr>{['Requirement', 'Expected', 'Actual', 'Tolerance', 'Method', 'Evidence source', 'Time', 'Status'].map((h) => <th key={h} className="py-2 pr-4 font-normal">{h}</th>)}</tr></thead>
                <tbody>{results.map((r) => (
                  <tr key={r.req.id} className="border-t border-seam align-top hover:bg-raised">
                    <td className="py-2.5 pr-4"><button type="button" className="text-left font-bold hover:text-electric hover:underline" onClick={() => setOpen(r.req.id)}>{r.req.id} {r.req.name}</button></td>
                    <td className="py-2.5 pr-4">{r.expected}</td><td className="py-2.5 pr-4">{r.actual}</td><td className="py-2.5 pr-4 whitespace-nowrap">{r.toleranceText}</td>
                    <td className="py-2.5 pr-4 text-soft">{r.method}</td><td className="py-2.5 pr-4 text-soft">{r.source}</td><td className="py-2.5 pr-4 whitespace-nowrap tabular-nums">{clock(r.at)}</td><td className="py-2.5"><VerdictTag verdict={r.verdict} /></td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
      </Panel>
    </>
  )
}

export function Contract() {
  const { ready, results, log } = useVerification()
  const [params, setParams] = useSearchParams()
  const mission = useStore((s) => s.flown)
  const { contract, setContract } = useStore()
  const [edit, setEdit] = useState<Requirement | null>(null)
  const req = params.get('req')
  const stage = (params.get('stage') as Stage | null) ?? (ready || req ? 'verify' : 'define')
  const put = (p: Record<string, string | null>) => setParams((cur) => {
    const n = new URLSearchParams(cur)
    for (const [k, v] of Object.entries(p)) if (v == null) n.delete(k); else n.set(k, v)
    return n
  }, { replace: true })
  const result = ready ? results.find((r) => r.req.id === req) ?? null : null
  return (
    <>
      <PageHead title="Mission contract">Each requirement is agreed before flight, checked against the recorded log after it, and linked to the records that prove it. The engine runs on the ground, outside the flight-control loop, and never commands the aircraft.</PageHead>
      <Pipeline stage={stage} setStage={(s) => put({ stage: s, req: null })} />
      {stage === 'define' && <Define />}
      {stage === 'collect' && <Collect />}
      {stage === 'verify' && <Verify setOpen={(id) => put({ req: id, stage: 'verify' })} />}
      <EvidenceDetail result={result} log={log} onClose={() => put({ req: null })} onEdit={(id) => { put({ req: null, stage: 'verify' }); setEdit(contract.find((c) => c.id === id) ?? null) }} />
      <RequirementEditor value={edit} isNew={false} mission={mission} onClose={() => setEdit(null)} onSave={(r) => { setContract(contract.map((x) => (x.id === r.id ? r : x))); setEdit(null) }} />
    </>
  )
}
