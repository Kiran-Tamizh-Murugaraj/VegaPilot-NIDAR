import { ArrowDown, ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { PageHead, Panel, cx } from '@/components/ui'

const ONBOARD = [['Approved sensors', 'IMU, GNSS and others on the organiser list'], ['State estimation', 'Position, velocity and attitude'], ['Stabilisation', 'Attitude control loop'], ['Navigation', 'Waypoints and flight modes'], ['Motor outputs', 'To the ESCs and motors']]
const GROUND = [['Flight logs', 'Recorded or approved telemetry'], ['Data validation', 'Fields, gaps and trust'], ['Requirement checks', 'Passed, Failed or Not verified'], ['Evidence mapping', 'Verdict to log records'], ['Report', 'PDF and JSON']]

/** Coverage of the official brief. "Onboard" rows can only be shown on real hardware. */
const COVERAGE: { ref: string; need: string; here: string; to?: string; state: 'shown' | 'hardware' }[] = [
  { ref: 'Section 4, 6', need: 'Show vehicle status, location, flight mode, battery and mission progress', here: 'Command centre', to: '/', state: 'shown' },
  { ref: 'Section 8', need: 'Relay location, altitude, mode, battery, mission, failsafe and link status', here: 'Command centre status strip', to: '/', state: 'shown' },
  { ref: 'Section 6', need: 'Configure waypoints and review the mission', here: 'Mission planner', to: '/planner', state: 'shown' },
  { ref: 'Section 6, 10', need: 'Return-to-launch and mission abort request', here: 'Command centre, simulated only', to: '/', state: 'shown' },
  { ref: 'Section 10', need: 'Seven failsafe conditions', here: 'Safety and failsafe', to: '/safety', state: 'shown' },
  { ref: 'Section 4, 7', need: 'Log flight data for post-flight review', here: 'Mission replay and contract', to: '/replay', state: 'shown' },
  { ref: 'Section 3', need: 'Bill of materials with make, model, manufacturer, origin and supplier', here: 'Hardware trust map', to: '/hardware', state: 'shown' },
  { ref: 'Section 4, 5', need: 'Sensor reading, stable attitude control and motor outputs on ARIES v3', here: 'Onboard firmware', state: 'hardware' },
  { ref: 'Section 6', need: 'Mission upload and commands over the approved communication module', here: 'Onboard firmware and link', state: 'hardware' },
  { ref: 'Section 7', need: 'Hover, controlled movement, gates, course and safe landing on the standard airframe', here: 'Flight demonstration', state: 'hardware' },
]

function Flow({ items, tone }: { items: string[][]; tone: 'on' | 'ground' }) {
  return (
    <ol className="grid gap-2 lg:grid-cols-5 lg:gap-0">
      {items.map(([t, d], i) => (
        <li key={t} className="flex flex-col items-stretch lg:flex-row lg:items-center">
          <div className={cx('min-h-[84px] flex-1 rounded-[4px] border px-4 py-3', tone === 'on' ? 'border-electric/60 bg-electric/10' : 'border-cyan/50 bg-cyan/8')}><b className="block text-sm">{t}</b><span className="text-xs text-soft">{d}</span></div>
          {i < items.length - 1 && <><ArrowRight size={18} className="mx-1.5 hidden shrink-0 text-dim lg:block" aria-hidden /><ArrowDown size={16} className="mx-auto mt-2 text-dim lg:hidden" aria-hidden /></>}
        </li>
      ))}
    </ol>
  )
}

export function Boundary() {
  return (
    <>
      <PageHead title="System boundary">The aircraft flies itself. The ground checks what it did. This page shows which side is responsible for what, and which parts of the brief only real hardware can prove.</PageHead>
      <div className="border-y border-seam bg-hull px-4 py-6 lg:px-6">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">Onboard: ARIES v3 / VEGA autopilot</h2><p className="text-xs text-dim">Proposed. Real-time flight control and failsafes live only here.</p></div>
        <Flow items={ONBOARD} tone="on" />
        <p className="mt-2 text-xs text-soft">Also onboard: validated failsafe behaviour, telemetry and commands, logging.</p>
        <div className="my-5 grid items-center gap-4 border-y border-dashed border-edge py-4 md:grid-cols-[1fr_auto_1fr]">
          <p className="text-sm md:text-right"><b>Flight logs and telemetry come down</b><span className="block text-xs text-soft">Over the organiser-approved communication module</span></p>
          <ArrowDown size={30} className="hidden text-electric md:block" aria-hidden />
          <p className="text-sm"><b>No verification command goes up</b><span className="block text-xs text-soft">The contract engine cannot write to the flight-control loop</span></p>
        </div>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">Ground: VEGAPilot verification layer</h2><p className="text-xs text-dim">Runs after flight, separately from the mission-planning ground station.</p></div>
        <Flow items={GROUND} tone="ground" />
      </div>
      <div className="console border-t-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Official brief, mapped to this demonstration">
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="text-xs text-dim"><tr>{['Requirement', 'Brief', 'Where', 'Status'].map((h) => <th key={h} className="py-2 pr-4 font-normal">{h}</th>)}</tr></thead>
            <tbody>{COVERAGE.map((c) => <tr key={c.need} className="border-t border-seam align-top"><td className="py-2 pr-4">{c.need}</td><td className="py-2 pr-4 whitespace-nowrap text-dim">{c.ref}</td><td className="py-2 pr-4">{c.to ? <Link className="text-electric hover:underline" to={c.to}>{c.here}</Link> : c.here}</td><td className={cx('py-2 text-xs font-bold whitespace-nowrap', c.state === 'shown' ? 'text-cyan' : 'text-warn')}>{c.state === 'shown' ? 'Shown in simulation' : 'Needs real hardware'}</td></tr>)}</tbody></table></div>
          <p className="mt-3 text-xs text-dim">Section 6 of the brief does not accept simulation-only output for final evaluation. This interface demonstrates the design until hardware integration is complete.</p>
        </Panel>
        <Panel title="Not yet established">
          <ul className="space-y-3 text-sm">
            {[['Firmware route', 'ArduPilot or PX4 adaptation to VEGA is not verified.'], ['Protocol', 'A MAVLink connection to Mission Planner depends on compatibility checks.'], ['Component models', 'Pending the organiser component list and supplier documents.'], ['Failsafe behaviour', 'Proposed only. Needs firmware support and controlled testing.'], ['Thresholds and tolerances', 'Illustrative until confirmed against the official rulebook.'], ['Verification accuracy', 'Not measured on real flight logs yet.']].map(([k, d]) => <li key={k} className="border-b border-seam pb-2.5 last:border-0"><b className="block">{k}</b><span className="text-soft">{d}</span></li>)}
          </ul>
        </Panel>
      </div>
    </>
  )
}
