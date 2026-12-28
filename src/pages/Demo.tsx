import { Play, RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { ConfidenceRibbon, TimeAxis } from '@/components/instruments/ConfidenceRibbon'
import { Button, PageHead, Panel, Segmented, Switch, VerdictIcon, cx } from '@/components/ui'
import { defaultContract } from '@/data/contract'
import { SCENARIOS, SCENARIO_IDS } from '@/data/scenarios'
import { recordLog } from '@/engine/log'
import { evaluateAll, tally } from '@/engine/verify'
import { VERDICT_LABEL, clock } from '@/lib/format'
import { simulate } from '@/sim/simulate'
import { useVerification } from '@/store/hooks'
import { useStore } from '@/store/useStore'
import type { Flight, Omissions } from '@/types'

function moments(f: Flight) {
  const low = f.transitions.find((c) => c.to === 'DEGRADED'), resp = f.transitions.find((c) => c.requestedMode)
  return [
    { label: 'Takeoff', t: 7 },
    ...(f.focus ? [{ label: `WP${f.focus.wp} hold`, t: f.focus.from - 2 }] : []),
    ...(low ? [{ label: 'Confidence drops', t: low.t - 2 }] : []),
    ...(resp ? [{ label: 'Response requested', t: resp.t - 1 }] : []),
    { label: 'Landing', t: f.duration - 18 },
    { label: 'After flight', t: f.duration },
  ].filter((m) => m.t >= 0)
}

function Controls() {
  const scenario = useStore((s) => s.scenario)
  const o = useStore((s) => s.options[s.scenario])
  const { setOptions } = useStore.getState()
  if (scenario === 'normal') return (
    <div>
      <label htmlFor="wind" className="text-sm font-bold">Drift during the WP3 hold: up to {o.windDrift.toFixed(1)} m</label>
      <input id="wind" type="range" className="slider mt-2 block w-full" min={0} max={6} step={0.2} value={o.windDrift} onChange={(e) => setOptions({ windDrift: Number(e.target.value) })} />
      <p className="mt-1 text-sm text-soft">Push this beyond the ±3 m tolerance and the position hold should fail, because the log then shows the aircraft outside the limit.</p>
    </div>
  )
  if (scenario === 'degraded') return (
    <div>
      <p className="mb-2 text-sm font-bold">When confidence reaches LOW, the simulated autopilot</p>
      <Segmented label="Autopilot response" value={o.response} onChange={(response) => setOptions({ response })} options={[{ value: 'observed', label: 'responds in 2.5 s' }, { value: 'late', label: 'responds in 9 s' }, { value: 'none', label: 'never responds' }]} />
      <p className="mt-3 text-sm text-soft">The warning looks the same in all three cases. Only the mode record tells them apart, and the contract allows 5 s.</p>
    </div>
  )
  const names: Record<keyof Omissions, string> = { position: 'Position, for 14 s of the WP3 hold', mode: 'Flight-mode records', battery: 'Battery, before landing', navHealth: 'Navigation health' }
  return (
    <div>
      <p className="mb-2 text-sm font-bold">Leave out of the recorded log</p>
      <div className="grid gap-2.5 sm:grid-cols-2">{(Object.keys(names) as (keyof Omissions)[]).map((k) => <Switch key={k} checked={o.omissions[k]} onChange={(v) => setOptions({ omissions: { ...o.omissions, [k]: v } })} label={names[k]} />)}</div>
      <p className="mt-3 text-sm text-soft">The live display still shows these values. Verification can only use what was recorded.</p>
    </div>
  )
}

const TOUR = [
  { to: '/', title: 'What the aircraft is doing', text: 'Command centre: position, mode, battery and progress at a glance.', at: null },
  { to: '/navigation', title: 'How healthy its navigation is', text: 'Load scenario 2 and watch confidence step down to LOW.', at: 'degraded' as const },
  { to: '/safety', title: 'What happens when it degrades', text: 'Follow detection, request and observed response as separate facts.', at: null },
  { to: '/contract', title: 'Whether requirements were met', text: 'Finish the flight and open the evidence thread.', at: 'finish' as const },
  { to: '/reports', title: 'What evidence supports it', text: 'Download the verification report as a PDF.', at: 'finish' as const },
]

export function Demo() {
  const { scenario, options, flown, flight, contractEdited, contract } = useStore()
  const t = useStore((s) => s.t)
  const { setScenario, seek, setPlaying, finish, resetDemo } = useStore.getState()
  const v = useVerification()
  const navigate = useNavigate()
  const previews = useMemo(() => Object.fromEntries(SCENARIO_IDS.map((id) => {
    const f = simulate(flown, { scenario: id, options: options[id], injections: [] })
    const log = recordLog(f, options[id].omissions)
    return [id, { f, notes: log.notes, n: tally(evaluateAll(contractEdited ? contract : defaultContract(id), log, flown)) }]
  })), [flown, options, contract, contractEdited])
  return (
    <>
      <PageHead title="Demo mode" actions={<Button onClick={resetDemo}><RotateCcw size={14} />Reset demo</Button>}>Three simulated flights of the same mission. Change a condition and the flight, the log and every verdict are recomputed. No result on this page is stored in advance.</PageHead>
      <div className="console lg:grid-cols-3">
        {SCENARIO_IDS.map((id) => {
          const s = SCENARIOS[id], p = previews[id], on = id === scenario
          return (
            <section key={id} className={cx('relative flex flex-col bg-hull px-5 py-5', on && '!bg-raised')}>
              {on && <span className="absolute inset-x-0 top-0 h-[3px] bg-electric" />}
              <p className="text-xs text-dim">Scenario {s.n}</p>
              <h2 className="text-lg font-bold">{s.name}</h2>
              <p className="mt-1.5 text-sm text-soft">{s.summary}</p>
              <div className="my-4"><ConfidenceRibbon samples={p.f.samples} duration={p.f.duration} height={34} label={`Navigation confidence in ${s.name.toLowerCase()}`} /></div>
              <div className="flex-1"><p className="text-sm">{s.shows}</p>{p.notes.length > 0 && <ul className="mt-2 list-disc pl-4 text-xs text-warn">{p.notes.map((x) => <li key={x}>{x}</li>)}</ul>}</div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="flex gap-3 text-sm tabular-nums">{([['PASSED', p.n.passed], ['FAILED', p.n.failed], ['NOT_VERIFIED', p.n.unverified]] as const).map(([k, n]) => <span key={k} title={VERDICT_LABEL[k]} className={cx('inline-flex items-center gap-1', n === 0 && 'opacity-40')}><VerdictIcon verdict={k} size={15} />{n}<span className="sr-only">{VERDICT_LABEL[k]}</span></span>)}</p>
                <Button variant={on ? 'secondary' : 'primary'} onClick={() => setScenario(id)}><Play size={14} />{on ? 'Restart' : 'Run scenario'}</Button>
              </div>
            </section>
          )
        })}
      </div>
      <div className="console border-t-0 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="stack">
          <Panel title={`${SCENARIOS[scenario].name}: change the conditions`} bodyClass="px-5 pt-1 pb-5"><Controls /></Panel>
          <Panel title="Jump to a moment" aside={clock(t)} bodyClass="px-5 pt-1 pb-5">
            <ConfidenceRibbon samples={flight.samples} duration={flight.duration} t={t} upTo={t} height={30} onSeek={seek} label="Simulation clock" /><div className="mt-1"><TimeAxis duration={flight.duration} /></div>
            <div className="mt-3 flex flex-wrap gap-2">{moments(flight).map((m) => <Button small key={m.label} onClick={() => { if (m.t >= flight.duration) finish(); else { seek(m.t); setPlaying(true) } }}>{m.label}<span className="text-dim tabular-nums">{clock(m.t)}</span></Button>)}</div>
          </Panel>
          <Panel title="Verdicts for this flight" aside={v.ready ? <Link to="/contract?stage=verify" className="text-electric hover:underline">Open evidence</Link> : 'Issued after landing'} bodyClass="px-5 pt-1 pb-5">
            {v.ready ? <ul className="grid gap-x-8 sm:grid-cols-2">{v.results.map((r) => <li key={r.req.id}><Link to={`/contract?req=${r.req.id}`} className="flex items-center gap-2.5 border-b border-seam py-1.5 text-sm hover:text-electric"><VerdictIcon verdict={r.verdict} size={15} /><span className="min-w-0 flex-1 truncate">{r.req.name}</span><span className="truncate text-xs text-soft">{VERDICT_LABEL[r.verdict]}</span></Link></li>)}</ul>
              : <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-soft">The flight is still in progress.</p><Button small variant="primary" onClick={finish}>Finish flight and verify</Button></div>}
          </Panel>
        </div>
        <Panel title="Five-step walkthrough" aside="About two minutes" bodyClass="px-5 pt-1 pb-5">
          <ol>
            {TOUR.map((s, i) => (
              <li key={s.to} className="flex gap-4 border-b border-seam py-3.5 last:border-0">
                <span className="grid size-7 shrink-0 place-items-center rounded-full border border-electric text-sm font-bold text-electric">{i + 1}</span>
                <div className="flex-1"><p className="font-bold">{s.title}</p><p className="text-sm text-soft">{s.text}</p></div>
                <Button small className="self-center" onClick={() => { if (s.at === 'degraded') setScenario('degraded', 90); if (s.at === 'finish') finish(); navigate(s.to) }}>Show</Button>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </>
  )
}
