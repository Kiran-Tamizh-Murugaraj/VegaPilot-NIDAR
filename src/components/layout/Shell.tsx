import {
  Activity, Bell, Boxes, ChevronsRight, Clapperboard, FileCheck2, FileText, FlaskConical, Gauge, Map as MapIcon, Menu,
  Network, Pause, Play, RotateCcw, ShieldAlert, X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import { ConfidenceRibbon } from '@/components/instruments/ConfidenceRibbon'
import { Button, Dot, IconButton, SEVERITY_COLOR, Segmented, cx } from '@/components/ui'
import { SCENARIOS, SCENARIO_IDS } from '@/data/scenarios'
import { clock } from '@/lib/format'
import { useSeenEvents, useVerification } from '@/store/hooks'
import { useStore } from '@/store/useStore'
import type { ScenarioId } from '@/types'

const NAV = [
  { group: 'Fly', items: [
    { to: '/', label: 'Command centre', icon: Gauge },
    { to: '/planner', label: 'Mission planner', icon: MapIcon },
    { to: '/navigation', label: 'Navigation health', icon: Activity },
    { to: '/safety', label: 'Safety and failsafe', icon: ShieldAlert },
  ] },
  { group: 'Prove', items: [
    { to: '/contract', label: 'Mission contract', icon: FileCheck2 },
    { to: '/replay', label: 'Mission replay', icon: Clapperboard },
    { to: '/reports', label: 'Evidence reports', icon: FileText },
    { to: '/hardware', label: 'Hardware trust map', icon: Boxes },
  ] },
  { group: 'Present', items: [
    { to: '/demo', label: 'Demo mode', icon: FlaskConical },
    { to: '/boundary', label: 'System boundary', icon: Network },
  ] },
]

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
      <path d="M4 6l12 21L28 6" fill="none" stroke="#4a90ff" strokeWidth="3.400" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M10.500 6.500L16 16l5.500-9.500" fill="none" stroke="#35d0e6" strokeWidth="2.400" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ready, counts } = useVerification()
  return (
    <>
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-[1090] bg-night/70 lg:hidden" onClick={onClose} />}
      <aside className={cx('fixed inset-y-0 left-0 z-[1100] flex w-60 flex-col border-r border-seam bg-well transition-transform lg:visible lg:translate-x-0', open ? 'translate-x-0' : 'invisible -translate-x-full')}>
        <div className="flex h-16 items-center gap-3 px-5">
          <Logo />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-lg font-bold">VEGAPilot</p>
            <p className="text-2xs text-dim">ARIES v3 / VEGA</p>
          </div>
          <IconButton label="Close menu" className="lg:hidden" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pt-3">
          {NAV.map((g) => (
            <div key={g.group} className="mb-5">
              <p className="mb-1 px-2.5 text-xs text-dim">{g.group}</p>
              {g.items.map(({ to, label, icon: I }) => (
                <NavLink key={to} to={to} end={to === '/'} onClick={onClose}
                  className={({ isActive }) => cx('relative flex items-center gap-3 rounded-[4px] px-2.5 py-2 text-sm', isActive ? 'bg-raised font-bold text-ink before:absolute before:inset-y-1.5 before:-left-3 before:w-[3px] before:rounded-r before:bg-electric' : 'text-soft hover:bg-hull hover:text-ink')}>
                  <I size={17} strokeWidth={1.8} aria-hidden />
                  <span className="flex-1">{label}</span>
                  {to === '/contract' && ready && (counts.failed > 0
                    ? <span className="text-xs font-bold text-crit" title="Failed requirements">{counts.failed}</span>
                    : counts.unverified > 0 ? <span className="text-xs font-bold text-warn" title="Requirements not verified">{counts.unverified}</span>
                      : <Dot color="var(--color-good)" />)}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-seam px-5 py-4 text-xs leading-relaxed text-dim">
          <p className="font-bold text-soft">Team Quantix</p>
          <p>Sri Manakula Vinayagar Engineering College</p>
          <p className="mt-1">NIDAR 2026–27, Track 2</p>
        </div>
      </aside>
    </>
  )
}

function Notifications() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const events = useSeenEvents()
  const readAt = useStore((s) => s.readAt)
  const markRead = useStore((s) => s.markRead)
  const list = events.filter((e) => e.severity !== 'info').slice().reverse()
  const unread = list.filter((e) => e.seenAt > readAt && e.severity !== 'good').length
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={box} className="relative">
      <IconButton label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={open} onClick={() => { setOpen(!open); markRead() }}>
        <Bell size={18} />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-crit px-1 text-[10px] font-bold text-night">{unread}</span>}
      </IconButton>
      {open && (
        <div className="absolute right-0 z-[1200] mt-2 w-[min(23rem,calc(100vw-1.5rem))] rounded-md border border-edge bg-hull shadow-2xl">
          <p className="border-b border-seam px-4 py-2.5 text-sm font-bold">Notifications</p>
          <ul className="max-h-96 overflow-y-auto">
            {list.length === 0 && <li className="px-4 py-5 text-sm text-soft">No warnings in this flight so far. They appear here as the simulation raises them.</li>}
            {list.map((e) => (
              <li key={e.id} className="flex gap-3 border-b border-seam px-4 py-2.5 last:border-0">
                <Dot color={SEVERITY_COLOR[e.severity]} className="mt-1.5" />
                <div className="min-w-0 flex-1"><p className="text-sm">{e.title}</p><p className="text-xs text-dim">{e.detail}</p></div>
                <span className="text-xs text-dim tabular-nums">{clock(e.t)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ClockBar({ onMenu }: { onMenu: () => void }) {
  const { flight, scenario, t, playing, rate } = useStore()
  const { setScenario, setPlaying, setRate, finish, seek, resetDemo } = useStore.getState()
  const landed = t >= flight.duration
  return (
    <header className="sticky top-0 z-[1000] border-b border-seam bg-night/95">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 lg:h-16 lg:flex-nowrap lg:px-5 lg:py-0">
        <IconButton label="Open menu" className="lg:hidden" onClick={onMenu}><Menu size={20} /></IconButton>
        <span className="inline-flex items-center gap-2 rounded-[3px] border border-warn/70 bg-warn/10 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-warn" title="All telemetry is simulated. No aircraft is connected and no commands are sent.">
          <span className="hatch size-3 rounded-[2px] border border-warn" aria-hidden />Demo: simulated data
        </span>
        <select aria-label="Scenario" value={scenario} onChange={(e) => setScenario(e.target.value as ScenarioId)} className="field order-1 !w-auto min-w-0 flex-1 lg:order-none lg:flex-none">
          {SCENARIO_IDS.map((id) => <option key={id} value={id}>{SCENARIOS[id].n}. {SCENARIOS[id].name}</option>)}
        </select>
        <div className="flex items-center gap-1.5">
          <IconButton label={playing ? 'Pause simulation' : landed ? 'Fly again' : 'Resume simulation'} className="bg-raised text-ink" onClick={() => setPlaying(!playing)}>
            {playing ? <Pause size={16} /> : landed ? <RotateCcw size={15} /> : <Play size={16} />}
          </IconButton>
          <span className="w-[5.2rem] text-center text-lg font-bold tabular-nums" aria-label="Mission clock">{clock(t)}</span>
        </div>
        <div className="hidden min-w-24 flex-1 xl:block">
          <ConfidenceRibbon samples={flight.samples} duration={flight.duration} t={t} upTo={t} height={20} onSeek={seek} label="Simulation clock" />
        </div>
        <div className="hidden sm:block lg:hidden xl:block"><Segmented small label="Simulation speed" value={rate} onChange={setRate} options={[1, 2, 4, 8].map((r) => ({ value: r, label: `${r}x` }))} /></div>
        <div className="order-2 ml-auto flex items-center gap-1.5 lg:order-none xl:ml-0">
          <Button small className="!hidden min-[1420px]:!inline-flex" disabled={landed} onClick={finish} title="Jump to the end of the flight"><ChevronsRight size={15} />Skip to landing</Button>
          <Button small onClick={resetDemo}><RotateCcw size={13} />Reset demo</Button>
          <Notifications />
        </div>
      </div>
    </header>
  )
}

function Toasts() {
  const { toasts, dismiss } = useStore()
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[1300] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2" role="status" aria-live="polite">
      {toasts.map((t) => <ToastItem key={t.id} {...t} onDone={() => dismiss(t.id)} />)}
    </div>
  )
}
function ToastItem({ severity, title, detail, onDone }: { severity: 'info' | 'good' | 'warn' | 'critical'; title: string; detail?: string; onDone: () => void }) {
  const done = useRef(onDone)
  useEffect(() => {
    const id = setTimeout(() => done.current(), severity === 'critical' ? 8000 : 5500)
    return () => clearTimeout(id)
  }, [severity])
  return (
    <div className="drawer pointer-events-auto flex items-start gap-3 rounded-[4px] border border-edge bg-raised px-3.5 py-3 shadow-2xl">
      <Dot color={SEVERITY_COLOR[severity]} className="mt-1.5" />
      <div className="min-w-0 flex-1"><p className="text-sm font-bold">{title}</p>{detail && <p className="mt-0.5 text-xs text-soft">{detail}</p>}</div>
      <button type="button" aria-label="Dismiss" className="text-dim hover:text-ink" onClick={onDone}><X size={15} /></button>
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      useStore.getState().tick(Math.min(1, (now - last) / 1000))
      last = now
    }, 100)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="min-h-dvh lg:pl-60">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[1400] focus:bg-electric focus:px-3 focus:py-2 focus:text-night">Skip to content</a>
      <Sidebar open={menu} onClose={() => setMenu(false)} />
      <ClockBar onMenu={() => setMenu(true)} />
      <main id="main" tabIndex={-1} className="outline-none">{children}</main>
      <Toasts />
    </div>
  )
}
