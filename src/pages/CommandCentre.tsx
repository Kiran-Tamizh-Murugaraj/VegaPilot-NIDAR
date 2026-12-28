import { BatteryMedium, CornerDownLeft, OctagonMinus, Satellite, Signal } from 'lucide-react'
import { memo, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ConfidenceLadder } from '@/components/instruments/ConfidenceLadder'
import { FlightDisplay } from '@/components/instruments/FlightDisplay'
import { TelemetryChart } from '@/components/instruments/TelemetryChart'
import { MissionMap } from '@/components/map/MissionMap'
import { Button, Dialog, Dot, Panel, SEVERITY_COLOR, VerdictIcon, VerdictTag, cx } from '@/components/ui'
import { rank } from '@/engine/confidence'
import { expectedText } from '@/engine/verify'
import { MODE_LABEL, VERDICT_LABEL, clock, metres, num } from '@/lib/format'
import { useLive, useReceived, useSeenEvents, useVerification } from '@/store/hooks'
import { useStore } from '@/store/useStore'

function Cell({ label, children, tone, icon }: { label: string; children: ReactNode; tone?: string; icon?: ReactNode }) {
  return (
    <div className="min-w-0 bg-hull px-4 py-2.5">
      <p className="text-xs text-dim">{label}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-base font-bold whitespace-nowrap" style={{ color: tone }}>{icon}{children}</p>
    </div>
  )
}

function StatusStrip() {
  const s = useLive()
  const safety = useStore((st) => st.flight.safety)
  const active = safety.filter((o) => o.trigger !== 'Planned end of mission' && o.detectedAt <= s.t)
  const good = 'var(--color-good)', warn = 'var(--color-warn)', crit = 'var(--color-crit)'
  const done = s.status === 'Complete'
  return (
    <div className="console grid-cols-2 sm:grid-cols-4 xl:grid-cols-8">
      <Cell label="Vehicle">VEGAPilot-01</Cell>
      <Cell label="Link (simulated)" tone={s.link ? good : crit} icon={<Signal size={15} />}>{s.link ? 'Connected' : `Lost ${s.stale.toFixed(0)} s`}</Cell>
      <Cell label="Flight mode">{MODE_LABEL[s.mode]}</Cell>
      <Cell label="Arming" tone={s.armed ? warn : undefined}>{s.armed ? 'Armed' : 'Disarmed'}</Cell>
      <Cell label="GNSS" tone={!s.fix ? crit : s.sats < 10 ? warn : good} icon={<Satellite size={15} />}>{s.fix ? `${s.sats} satellites` : 'No fix'}</Cell>
      <Cell label="Battery" tone={s.battery < 25 ? crit : s.battery < 40 ? warn : good} icon={<BatteryMedium size={16} />}>{s.battery.toFixed(0)}%</Cell>
      <Cell label="Mission" tone={done ? good : s.status === 'Safe response' || s.status === 'Ended early' ? warn : undefined}>{s.status}</Cell>
      <Cell label="Failsafe" tone={active.length ? warn : undefined}>{active.length ? `${active.length} raised` : 'None raised'}</Cell>
    </div>
  )
}

function Confidence() {
  const s = useLive()
  const transitions = useStore((st) => st.flight.transitions)
  const last = transitions.filter((c) => c.t <= s.t).at(-1)
  return (
    <Panel title="Navigation confidence" aside={<Link to="/navigation" className="text-electric hover:underline">Details</Link>}>
      <ConfidenceLadder level={s.confidence} since={s.t - (last?.t ?? 0)} hacc={s.hacc} stale={!s.link} />
    </Panel>
  )
}

function LiveMap() {
  const s = useLive()
  const trail = useReceived()
  const mission = useStore((st) => st.flown)
  const wp = mission.waypoints[s.target - 1]
  return (
    <MissionMap mission={mission} trail={trail} aircraft={{ ...s }} done={s.done} active={s.done < mission.waypoints.length ? s.target : undefined}
      className="h-80 md:h-full md:min-h-[430px]" legend fitToken={`${mission.id}-${mission.updatedAt}`}
      overlay={
        <div className="rounded-[4px] bg-night/80 px-3 py-2 text-xs">
          <p className="text-sm font-bold">{s.status === 'Holding' ? `Holding at WP${s.target}` : s.status === 'In progress' && wp ? `Flying to WP${s.target}` : s.status}</p>
          <p className="text-soft tabular-nums">{s.lat.toFixed(6)}, {s.lon.toFixed(6)}</p>
          {!s.link && <p className="font-bold text-crit">Last known position</p>}
        </div>
      } />
  )
}

function Readout({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-seam py-1.5">
      <dt className="text-xs text-dim">{label}</dt>
      <dd className="text-sm font-bold tabular-nums">{value}{unit && <span className="ml-1 text-xs font-normal text-soft">{unit}</span>}</dd>
    </div>
  )
}

function Instruments() {
  const s = useLive()
  const mission = useStore((st) => st.flown)
  return (
    <Panel title="Flight instruments" aside={s.link ? 'Updating' : <span className="text-crit">Frozen at last frame</span>} bodyClass="px-4 pb-4 md:max-xl:grid md:max-xl:grid-cols-2 md:max-xl:items-center md:max-xl:gap-8">
      <FlightDisplay roll={s.roll} pitch={s.pitch} heading={s.heading} speed={s.speed} alt={s.alt} stale={!s.link} targetAlt={s.status === 'Landing' ? 0 : mission.waypoints[s.target - 1]?.alt} />
      <dl className={cx('mt-2 grid grid-cols-2 content-start gap-x-5', !s.link && 'opacity-50')}>
        <Readout label="Latitude" value={s.lat.toFixed(5)} unit="°" />
        <Readout label="Longitude" value={s.lon.toFixed(5)} unit="°" />
        <Readout label="Roll" value={num(s.roll)} unit="°" />
        <Readout label="Pitch" value={num(s.pitch)} unit="°" />
        <Readout label="Yaw" value={num(s.yaw, 0)} unit="°" />
        <Readout label="Heading" value={num(s.heading, 0)} unit="°" />
        <Readout label="Voltage" value={num(s.voltage)} unit="V" />
        <Readout label="Signal" value={num(s.signal, 0)} unit="%" />
      </dl>
    </Panel>
  )
}

function MissionProgress() {
  const s = useLive()
  const mission = useStore((st) => st.flown)
  const n = mission.waypoints.length
  return (
    <div className="grid gap-x-8 gap-y-3 bg-hull px-4 py-3 md:grid-cols-[minmax(260px,1fr)_auto] md:items-center">
      <div>
        <div className="mb-2 flex justify-between gap-3 text-sm"><h2 className="font-bold">{mission.name}</h2><span className="text-soft tabular-nums">{n ? Math.round((s.done / n) * 100) : 0}% complete</span></div>
        <ol className="flex gap-1" aria-label={`${s.done} of ${n} waypoints complete`}>
          {mission.waypoints.map((w, i) => (
            <li key={w.id} className={cx('flex h-6 flex-1 items-center justify-center rounded-[2px] text-xs font-bold', i < s.done ? 'bg-good text-[#04150c]' : i + 1 === s.target && s.armed ? 'border border-cyan text-cyan' : 'border border-edge text-dim')}>{i + 1}</li>
          ))}
          <li className={cx('flex h-6 flex-1 items-center justify-center rounded-[2px] border text-xs', s.status === 'Complete' ? 'border-good bg-good font-bold text-[#04150c]' : s.status === 'Returning' || s.status === 'Landing' ? 'border-cyan font-bold text-cyan' : 'border-edge text-dim')}>Home</li>
        </ol>
      </div>
      <dl className="flex flex-wrap gap-x-7 gap-y-2 text-xs text-dim">
        {[['Completed', `${s.done}`], ['Remaining', `${n - s.done}`], ['Elapsed', clock(s.t)], ['Distance', metres(s.dist)], ['Status', s.status]].map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd className="text-base font-bold text-ink tabular-nums">{v}</dd></div>
        ))}
      </dl>
    </div>
  )
}

const Charts = memo(function Charts() {
  const got = useReceived()
  const duration = useStore((s) => s.flight.duration)
  const series = useMemo(() => {
    const v = (f: (s: (typeof got)[number]) => number) => got.map((s) => ({ t: s.t, v: s.link ? f(s) : null }))
    return { alt: v((s) => s.alt), bat: v((s) => s.battery), spd: v((s) => s.speed), nav: v((s) => rank(s.confidence)) }
  }, [got])
  const x: [number, number] = [0, duration]
  const nav = ['LOST', 'LOW', 'DEGRADED', 'HIGH']
  const last = got[got.length - 1]
  return (
    <div className="grid gap-px bg-seam sm:grid-cols-2">
      <Panel title="Altitude" aside={<span className="tabular-nums">{last.alt.toFixed(1)} m</span>} bodyClass="px-2 pb-2"><TelemetryChart height={178} name="Altitude" points={series.alt} unit="m" xDomain={x} domain={[0, 'auto']} ticks={[0, 10, 20, 30]} syncId="cc" /></Panel>
      <Panel title="Ground speed" aside={<span className="tabular-nums">{last.speed.toFixed(1)} m/s</span>} bodyClass="px-2 pb-2"><TelemetryChart height={178} name="Ground speed" points={series.spd} unit="m/s" xDomain={x} domain={[0, 8]} ticks={[0, 2, 4, 6, 8]} syncId="cc" /></Panel>
      <Panel title="Battery" aside={<span className="tabular-nums">{last.battery.toFixed(0)}%</span>} bodyClass="px-2 pb-2"><TelemetryChart height={178} name="Battery" points={series.bat} unit="%" xDomain={x} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} limit={25} limitLabel="Warning threshold" syncId="cc" /></Panel>
      <Panel title="Navigation confidence" aside={last.confidence} bodyClass="px-2 pb-2"><TelemetryChart height={178} name="Navigation confidence" points={series.nav} unit="" xDomain={x} domain={[0, 3.2]} ticks={[0, 1, 2, 3]} tickLabel={(v) => nav[Math.round(v)] ?? ''} step syncId="cc" color="var(--color-cyan)" /></Panel>
    </div>
  )
})

const Events = memo(function Events() {
  const events = useSeenEvents()
  const link = useStore((s) => s.flight.samples[Math.min(s.flight.samples.length - 1, Math.floor(s.t * 2))].link)
  return (
    <Panel title="Recent events" aside={`${events.length} recorded`} bodyClass="px-0 pb-2" className="lg:h-full">
      <ul className="max-h-[430px] overflow-y-auto" tabIndex={0} aria-label="Recent events">
        {!link && <li className="mx-4 mb-1 rounded-[3px] border border-crit/50 px-3 py-2 text-xs text-crit">Link lost. Events recorded onboard will appear when it returns.</li>}
        {[...events].reverse().map((e) => (
          <li key={e.id} className="flex gap-3 px-4 py-1.5">
            <span className="w-16 shrink-0 text-xs leading-5 text-dim tabular-nums">{clock(e.t)}</span>
            <Dot color={SEVERITY_COLOR[e.severity]} className="mt-1.5" />
            <div className="min-w-0"><p className="text-sm">{e.title}</p>{e.severity !== 'info' && <p className="text-xs text-dim">{e.detail}</p>}</div>
          </li>
        ))}
      </ul>
    </Panel>
  )
})

const ContractPanel = memo(function ContractPanel() {
  const { ready, results, counts, outcome } = useVerification()
  const contract = useStore((s) => s.contract)
  const finish = useStore((s) => s.finish)
  return (
    <Panel title="Mission contract" aside={<Link to="/contract" className="text-electric hover:underline">Open contract</Link>} bodyClass="flex flex-col px-0 pb-3">
      {ready && (
        <Link to="/contract" className="mx-4 mb-2 flex items-center gap-3 rounded-[4px] border border-edge bg-raised px-3 py-2.5 hover:border-electric">
          <VerdictIcon verdict={outcome.verdict} size={26} />
          <span><b className="block text-sm">{outcome.text}</b><span className="text-xs text-soft">{counts.passed} passed, {counts.failed} failed, {counts.unverified} not verified</span></span>
        </Link>
      )}
      <ul className="flex-1">
        {(ready ? results : contract.map((req) => ({ req, verdict: null, expected: expectedText(req) }))).map((r) => (
          <li key={r.req.id}>
            <Link to={`/contract?req=${r.req.id}`} className="flex items-center gap-3 px-4 py-1.5 hover:bg-raised">
              {r.verdict ? <VerdictIcon verdict={r.verdict} size={16} /> : <span className="size-4 shrink-0 rounded-full border border-edge" />}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{r.req.name}</span>{!ready && <span className="block truncate text-xs text-dim">{r.expected}</span>}</span>
              {r.verdict && <span className="text-xs text-soft">{VERDICT_LABEL[r.verdict]}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {!ready && (
        <div className="mx-4 mt-2 flex items-center justify-between gap-3 border-t border-seam pt-3 text-xs text-soft">
          <span>Collecting evidence. Verdicts need the full flight log.</span>
          <Button small onClick={finish}>Finish flight</Button>
        </div>
      )}
    </Panel>
  )
})

function OperatorActions() {
  const [ask, setAsk] = useState<'abort' | 'rtl' | null>(null)
  const inject = useStore((s) => s.inject)
  const landed = useStore((s) => s.t >= s.flight.duration)
  return (
    <>
      <Button disabled={landed} onClick={() => setAsk('rtl')}><CornerDownLeft size={15} />Simulate return to launch</Button>
      <Button disabled={landed} variant="danger" onClick={() => setAsk('abort')}><OctagonMinus size={15} />Simulate abort</Button>
      <Dialog open={ask != null} onClose={() => setAsk(null)} title={ask === 'abort' ? 'Simulate a mission abort?' : 'Simulate a return to launch?'} width="max-w-md"
        footer={<><Button onClick={() => setAsk(null)}>Keep flying</Button><Button variant="primary" onClick={() => { inject(ask!, true); setAsk(null) }}>{ask === 'abort' ? 'Simulate abort' : 'Simulate return'}</Button></>}>
        <p className="text-sm text-soft">This changes the simulated flight only. VEGAPilot’s ground software sends no commands to an aircraft from this demonstration.</p>
        <p className="mt-3 text-sm text-soft">{ask === 'abort' ? 'The simulated autopilot will hold position, then return and land.' : 'The simulated autopilot will fly back to the launch point and land.'} Remaining waypoints will not be flown, so their requirements should fail.</p>
      </Dialog>
    </>
  )
}

function Headline() {
  const { ready, outcome, counts } = useVerification()
  const s = useLive()
  const upload = useStore((st) => st.upload)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 lg:px-5">
      <div>
        <h1 className="text-xl font-bold">Command centre</h1>
        <p className="text-sm text-soft">Every mission has a contract. Every result has evidence.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ready && !upload && s.status !== 'Pre-flight' && <Link to="/contract" className="mr-2 inline-flex items-center gap-2 text-sm hover:underline"><VerdictTag verdict={outcome.verdict} />{counts.passed} of {counts.total} requirements proven</Link>}
        <OperatorActions />
      </div>
    </div>
  )
}

export function CommandCentre() {
  return (
    <>
      <Headline />
      <StatusStrip />
      <div className="console border-t-0 md:grid-cols-[minmax(290px,0.8fr)_minmax(0,1.5fr)] xl:grid-cols-[300px_minmax(0,1fr)_360px]">
        <Confidence />
        <LiveMap />
        <div className="grid bg-hull md:col-span-2 xl:col-span-1"><Instruments /></div>
      </div>
      <div className="border-b border-seam"><MissionProgress /></div>
      <div className="console border-t-0 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Charts />
        <Events />
        <ContractPanel />
      </div>
    </>
  )
}
