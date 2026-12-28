import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ResponseChain, type ChainStep } from '@/components/contract/ResponseChain'
import { ConfidenceLadder } from '@/components/instruments/ConfidenceLadder'
import { ConfidenceRibbon, TimeAxis } from '@/components/instruments/ConfidenceRibbon'
import { TelemetryChart } from '@/components/instruments/TelemetryChart'
import { Button, Empty, Illustrative, LevelTag, PageHead, Panel, cx } from '@/components/ui'
import { CONFIDENCE_CRITERIA, LEVELS } from '@/engine/confidence'
import { RESPONSE_LIMIT } from '@/engine/safety'
import { MODE_LABEL, clock } from '@/lib/format'
import { useLive, useReceived, useSeenEvents, useVerification } from '@/store/hooks'
import { useStore } from '@/store/useStore'
import type { ConfidenceTransition, RecordedLog } from '@/types'

/** Looks in the log for the mode the response asked for. Null means nothing to look for. */
function findResponse(c: ConfidenceTransition, log: RecordedLog, until: number) {
  if (!c.requestedMode) return null
  const win = log.samples.filter((s) => s.t >= c.t && s.t <= Math.min(until, c.t + RESPONSE_LIMIT))
  const hit = win.find((s) => s.mode === c.requestedMode)
  if (hit) return { state: 'observed' as const, at: hit.t }
  if (until < c.t + RESPONSE_LIMIT) return { state: 'waiting' as const, at: null }
  return { state: win.some((s) => s.mode == null) ? 'unrecorded' as const : 'absent' as const, at: null }
}

function chain(c: ConfidenceTransition, log: RecordedLog, t: number, ready: boolean): ChainStep[] {
  const r = findResponse(c, log, ready ? Infinity : t)
  const worse = c.warning != null
  return [
    { label: 'Health change', value: `Uncertainty ${c.hacc.toFixed(1)} m`, note: `${c.sats} satellites, ${c.fix ? 'fix held' : 'no fix'}`, state: 'done' },
    { label: 'Criteria evaluated', value: `${c.from} to ${c.to}`, note: clock(c.t), state: 'done' },
    { label: 'Warning', value: worse ? 'Raised' : 'Not needed', note: worse ? 'Shown to the operator' : 'Confidence improved', state: worse ? 'done' : 'idle' },
    { label: 'Response requested', value: c.requestedMode ? MODE_LABEL[c.requestedMode] : worse ? 'Operator alert' : 'None', note: c.requestedMode ? 'Carried out by the autopilot, not by this software' : undefined, state: worse ? 'done' : 'idle' },
    { label: 'Response observed', value: !r ? 'Not applicable' : r.state === 'observed' ? `After ${(r.at! - c.t).toFixed(1)} s` : r.state === 'waiting' ? 'Watching' : r.state === 'absent' ? `Not within ${RESPONSE_LIMIT} s` : 'Not recorded', note: r?.state === 'observed' ? 'Mode record found' : r?.state === 'absent' ? 'Mode records show no change in time' : undefined, state: !r || r.state === 'waiting' ? 'idle' : r.state === 'observed' ? 'done' : r.state === 'absent' ? 'bad' : 'unknown' },
    { label: 'Checked against log', value: !ready ? 'After landing' : !r ? 'Event recorded' : r.state === 'observed' ? 'Verified' : r.state === 'absent' ? 'Failed' : 'Not verified', state: !ready ? 'idle' : !r || r.state === 'observed' ? 'done' : r.state === 'absent' ? 'bad' : 'unknown' },
  ]
}

function Sensors() {
  const s = useLive()
  const shaking = Math.abs(s.roll) > 20
  const rows = [
    { name: 'GNSS receiver', value: s.fix ? `${s.sats} satellites, fix held` : 'No fix', tone: !s.fix ? 'crit' : s.sats < 10 ? 'warn' : 'good', state: !s.fix ? 'Fault' : s.sats < 10 ? 'Reduced' : 'Healthy' },
    { name: 'IMU', value: shaking ? `Roll ${s.roll.toFixed(0)}°` : 'Motion within limits', tone: shaking ? 'warn' : 'good', state: shaking ? 'High motion' : 'Healthy' },
    { name: 'State estimate', value: `${s.hacc.toFixed(1)} m horizontal uncertainty`, tone: s.hacc > 3.5 ? 'crit' : s.hacc > 1.5 ? 'warn' : 'good', state: s.fix ? 'GNSS aided' : 'Coasting on IMU' },
    { name: 'Telemetry link', value: s.link ? `${s.signal.toFixed(0)}% signal` : 'No frames received', tone: s.link ? 'good' : 'crit', state: s.link ? 'Healthy' : 'Lost' },
  ]
  const color = { good: 'text-good', warn: 'text-warn', crit: 'text-crit' }
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.name} className="flex items-baseline justify-between gap-3 border-b border-seam py-2 last:border-0">
          <span><b className="block text-sm">{r.name}</b><span className="text-xs text-soft tabular-nums">{r.value}</span></span>
          <span className={cx('text-xs font-bold whitespace-nowrap', color[r.tone as keyof typeof color])}>{r.state}</span>
        </li>
      ))}
    </ul>
  )
}

export function Navigation() {
  const live = useLive()
  const got = useReceived()
  const flight = useStore((s) => s.flight)
  const scenario = useStore((s) => s.scenario)
  const { setScenario, inject, seek } = useStore.getState()
  const { log, ready, results } = useVerification()
  const upload = useStore((s) => s.upload)
  const simLog = useStore((s) => s.recorded)
  const seen = flight.transitions.filter((c) => c.t <= live.t)
  const events = useSeenEvents().filter((e) => e.kind === 'confidence' || e.kind === 'gnss')
  const [pick, setPick] = useState<string | null>(null)
  const sel = seen.find((c) => c.id === pick) ?? seen.filter((c) => c.requestedMode).at(-1) ?? seen.at(-1)
  const series = useMemo(() => ({
    hacc: got.map((s) => ({ t: s.t, v: s.link ? s.hacc : null })),
    sats: got.map((s) => ({ t: s.t, v: s.link ? s.sats : null })),
  }), [got])
  const since = live.t - (seen.at(-1)?.t ?? 0)
  const xd: [number, number] = [0, flight.duration]
  const landed = ready && !upload
  const related = results.filter((r) => r.req.type === 'nav_confidence' || r.req.type === 'safe_response')
  return (
    <>
      <PageHead title="Navigation health" actions={<>
        {scenario !== 'degraded' && <Button onClick={() => setScenario('degraded', 84)}>Show degraded navigation</Button>}
        <Button onClick={() => inject('gnss', true)}>Simulate GNSS loss</Button>
      </>}>
        Confidence is graded from the position estimate, not from the GNSS receiver alone. Losing GNSS lowers confidence as uncertainty grows, but does not by itself mean navigation is lost.
      </PageHead>
      <div className="console xl:grid-cols-[430px_minmax(0,1fr)]">
        <Panel title="Current confidence" aside="Responses are proposed" bodyClass="px-5 pt-2 pb-5"><ConfidenceLadder level={live.confidence} since={since} hacc={live.hacc} stale={!live.link} large /></Panel>
        <div className="grid grid-rows-[auto_1fr] gap-px bg-seam">
          <Panel title="Confidence timeline" aside="Drag or use arrow keys to move the clock">
            <ConfidenceRibbon samples={flight.samples} duration={flight.duration} t={live.t} upTo={live.t} height={64} onSeek={seek} events={events} />
            <div className="mt-2"><TimeAxis duration={flight.duration} /></div>
          </Panel>
          <div className="grid gap-px bg-seam md:grid-cols-3">
            <Panel title="Sensor health"><Sensors /></Panel>
            <Panel title="Position uncertainty" aside={`${live.hacc.toFixed(1)} m`} bodyClass="px-2 pb-2"><TelemetryChart name="Position uncertainty" height={205} points={series.hacc} unit="m" xDomain={xd} domain={[0, (max: number) => Math.max(4, Math.ceil(max))]} limit={3.5} limitLabel="LOW above 3.5 m" syncId="nav" /></Panel>
            <Panel title="Satellites in use" aside={`${live.sats}`} bodyClass="px-2 pb-2"><TelemetryChart name="Satellites in use" height={205} points={series.sats} unit="satellites" digits={0} xDomain={xd} domain={[0, 20]} ticks={[0, 5, 10, 15, 20]} step syncId="nav" color="var(--color-cyan)" /></Panel>
          </div>
        </div>
      </div>
      <div className="console border-t-0">
        <Panel title="From detection to proof" aside={sel && `Event at ${clock(sel.t)}, ${sel.from} to ${sel.to}`} bodyClass="px-5 pt-2 pb-5">
          {sel ? <ResponseChain key={sel.id} steps={chain(sel, simLog, live.t, landed)} />
            : <Empty title="No confidence change so far" action={<Button variant="primary" onClick={() => setScenario('degraded', 90)}>Run the degraded navigation scenario</Button>}>When confidence changes, this shows each link from detection to the log record that proves the response.</Empty>}
          {sel && <p className="mt-4 text-xs text-dim">A warning or a request does not prove that the aircraft entered a safe mode. Only the mode record does.</p>}
        </Panel>
        <Panel title="Transition history" aside={`${seen.length} recorded`}>
          {seen.length === 0 ? <p className="pb-2 text-sm text-soft">Confidence has stayed at HIGH for the whole flight so far.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="text-xs text-dim"><tr>{['Time', 'Previous level', 'New level', 'Indicators', 'Warning generated', 'Requested response', 'Observed response'].map((h) => <th key={h} className="py-2 pr-4 font-normal">{h}</th>)}</tr></thead>
                <tbody>{seen.map((c) => {
                  const r = findResponse(c, simLog, landed ? Infinity : live.t)
                  return (
                    <tr key={c.id} className={cx('border-t border-seam', sel?.id === c.id && 'bg-raised')}>
                      <td className="py-2 pr-4 pl-1"><button type="button" onClick={() => setPick(c.id)} className="text-electric tabular-nums hover:underline">{clock(c.t)}</button></td>
                      <td className="py-2 pr-4"><LevelTag level={c.from} /></td><td className="py-2 pr-4"><LevelTag level={c.to} /></td>
                      <td className="py-2 pr-4 text-soft tabular-nums">{c.hacc.toFixed(1)} m, {c.sats} satellites</td>
                      <td className="py-2 pr-4">{c.warning ?? <span className="text-dim">None, improving</span>}</td>
                      <td className="py-2 pr-4">{c.requested ?? <span className="text-dim">None</span>}</td>
                      <td className="py-2 pr-4">{!r ? <span className="text-dim">No mode change expected</span> : r.state === 'observed' ? <span className="text-good">{MODE_LABEL[c.requestedMode!]} after {(r.at! - c.t).toFixed(1)} s</span> : r.state === 'waiting' ? <span className="text-soft">Watching</span> : r.state === 'absent' ? <span className="text-crit">Not recorded within {RESPONSE_LIMIT} s</span> : <span className="text-warn">Mode records missing</span>}</td>
                    </tr>)
                })}</tbody>
              </table>
            </div>)}
          {ready && related.length > 0 && <p className="mt-3 text-sm text-soft">Contract checks that use this data: {related.map((r, i) => <span key={r.req.id}>{i > 0 && ', '}<Link className="text-electric hover:underline" to={`/contract?req=${r.req.id}`}>{r.req.name}</Link></span>)}{upload && ` (from ${log.label})`}.</p>}
        </Panel>
        <Panel title="Grading criteria" aside={<Illustrative>Illustrative, to be replaced by tested criteria</Illustrative>}>
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">{LEVELS.map((l) => <div key={l}><dt><LevelTag level={l} /></dt><dd className="mt-1 text-sm text-soft">{CONFIDENCE_CRITERIA[l].text}</dd></div>)}</dl>
          <p className="mt-3 text-xs text-dim">A lower level must persist for 1 s and a higher level for 2 s before it is adopted, so one noisy frame cannot change it.</p>
        </Panel>
      </div>
    </>
  )
}
