import { BatteryWarning, CornerDownLeft, OctagonMinus, PlaneLanding, SatelliteDish, Unplug, Zap } from 'lucide-react'
import { useState } from 'react'
import { ResponseChain, type ChainStep } from '@/components/contract/ResponseChain'
import { Button, PageHead, Panel, Segmented, cx } from '@/components/ui'
import { RESPONSE_LIMIT, SAFETY_CONDITIONS, observe } from '@/engine/safety'
import { MODE_LABEL, clock } from '@/lib/format'
import { useStore } from '@/store/useStore'
import type { SafetyConditionId, SafetyOccurrence } from '@/types'

const ICON = { battery: BatteryWarning, link: Unplug, gnss: SatelliteDish, unstable: Zap, abort: OctagonMinus, rtl: CornerDownLeft, emergency: PlaneLanding }

export function Safety() {
  const { flight, recorded, injections } = useStore()
  const t = useStore((s) => Math.floor(s.t * 2) / 2)
  const landed = useStore((s) => s.t >= s.flight.duration)
  const { inject, clearInjections, finish } = useStore.getState()
  const [responds, setResponds] = useState<'yes' | 'no'>('yes')
  const latest = (id: SafetyConditionId) => flight.safety.filter((o) => o.condition === id && o.detectedAt <= t).at(-1)

  const steps = (o: SafetyOccurrence | undefined): ChainStep[] => {
    if (!o) return [
      { label: 'Detected', value: 'Not detected', state: 'idle' }, { label: 'Warning', value: 'None', state: 'idle' },
      { label: 'Response requested', value: 'None', state: 'idle' }, { label: 'Response observed', value: 'Nothing to observe', state: 'idle' },
      { label: 'Verification', value: 'Not exercised', state: 'idle' },
    ]
    const asked = o.requestedAt != null && o.requestedAt <= t
    const seen = observe(o, recorded)
    const windowOver = asked && t >= o.requestedAt! + RESPONSE_LIMIT
    const visible = seen.check === 'verified' ? seen.at! <= t : windowOver || landed
    return [
      { label: 'Detected', value: clock(o.detectedAt), note: o.trigger, state: 'done' },
      { label: 'Warning', value: o.warnedAt == null ? 'Not needed' : 'Raised', note: o.warnedAt == null ? 'Planned event' : clock(o.warnedAt), state: o.warnedAt == null ? 'idle' : 'done' },
      { label: 'Response requested', value: asked ? MODE_LABEL[o.requestedMode!] : 'None', note: asked ? clock(o.requestedAt) : 'Alert only', state: asked ? 'done' : 'idle' },
      { label: 'Response observed', value: !asked ? 'Nothing to observe' : !visible ? 'Watching for a mode record' : seen.check === 'verified' ? `At ${clock(seen.at)}` : seen.check === 'not_observed' ? 'Not observed' : 'No record', note: visible && asked ? seen.text : undefined, state: !asked || !visible ? 'idle' : seen.check === 'verified' ? 'done' : seen.check === 'not_observed' ? 'bad' : 'unknown' },
      { label: 'Verification', value: !landed ? 'After landing' : seen.check === 'verified' ? 'Verified in log' : seen.check === 'not_observed' ? 'Response failed' : 'Not verified', state: !landed ? 'idle' : seen.check === 'verified' ? 'done' : seen.check === 'not_observed' ? 'bad' : 'unknown' },
    ]
  }
  const raised = SAFETY_CONDITIONS.filter((c) => latest(c.id)).length

  return (
    <>
      <PageHead title="Safety and failsafe" actions={<>
        {injections.length > 0 && <Button onClick={clearInjections}>Clear simulated conditions</Button>}
        {!landed && <Button onClick={finish}>Finish flight and verify</Button>}
      </>}>
        A detected problem, a requested response and an observed response are different facts. An alert on this page never counts as proof that the aircraft acted.
      </PageHead>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-y border-seam bg-hull px-5 py-3.5">
        <p className="text-sm"><b className="tabular-nums">{raised} of 7</b> <span className="text-soft">conditions seen in this simulated flight. All responses are proposed and none is claimed as validated.</span></p>
        <div className="flex flex-wrap items-center gap-3 text-sm"><span className="text-soft">When a condition is simulated, the autopilot</span>
          <Segmented small label="Simulated autopilot behaviour" value={responds} onChange={setResponds} options={[{ value: 'yes', label: 'responds' }, { value: 'no', label: 'does not respond' }]} /></div>
      </div>
      <div className="console border-t-0">
        {SAFETY_CONDITIONS.map((c) => {
          const o = latest(c.id)
          const I = ICON[c.id]
          const planned = o?.trigger === 'Planned end of mission'
          return (
            <Panel key={c.id} bodyClass={cx('grid gap-x-8 gap-y-4 border-l-[3px] px-5 py-4 lg:grid-cols-[250px_minmax(0,1fr)_auto] lg:items-center', o && !planned ? 'border-warn' : 'border-transparent')}>
              <div className="flex gap-3">
                <I size={22} strokeWidth={1.7} className={cx('mt-0.5 shrink-0', o && !planned ? 'text-warn' : 'text-dim')} aria-hidden />
                <div><h2 className="text-base font-bold">{c.name}</h2><p className="text-xs text-dim">{c.criterion}</p><p className="mt-1 text-xs text-soft">Proposed: {c.response}</p></div>
              </div>
              <ResponseChain steps={steps(o)} />
              <Button small onClick={() => inject(c.id, responds === 'yes')} aria-label={`Simulate ${c.name.toLowerCase()}`}>Simulate</Button>
            </Panel>
          )
        })}
      </div>
      <p className="px-5 py-4 text-xs text-dim">The seven conditions come from section 10 of the NIDAR VEGAPilot brief. Thresholds are illustrative. Exact behaviour depends on the firmware route, which is not yet confirmed.</p>
    </>
  )
}
