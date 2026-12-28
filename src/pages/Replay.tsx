import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ConfidenceRibbon, TimeAxis } from '@/components/instruments/ConfidenceRibbon'
import { FlightDisplay } from '@/components/instruments/FlightDisplay'
import { TelemetryChart } from '@/components/instruments/TelemetryChart'
import { MissionMap } from '@/components/map/MissionMap'
import { Dot, Empty, IconButton, LevelTag, PageHead, Panel, SEVERITY_COLOR, Segmented, VerdictIcon, cx } from '@/components/ui'
import { LEVEL_INFO } from '@/engine/confidence'
import { STREAMS, coverage } from '@/engine/log'
import { MODE_LABEL, clock, num } from '@/lib/format'
import { useVerification } from '@/store/hooks'
import { useStore } from '@/store/useStore'
import type { LogSample } from '@/types'

const indexAt = (a: LogSample[], t: number) => {
  let lo = 0, hi = a.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m].t <= t) lo = m; else hi = m - 1 }
  return lo
}

export function Replay() {
  const { log, mission, results, ready } = useVerification()
  const upload = useStore((s) => s.upload)
  const [params] = useSearchParams()
  const end = log.samples.at(-1)?.t ?? 0
  const [t, setT] = useState(() => Math.min(end, Math.max(0, Number(params.get('t')) || 0)))
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(4)
  useEffect(() => { setT((v) => Math.min(v, end)) }, [end])
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      const d = ((now - last) / 1000) * rate
      last = now
      setT((v) => Math.min(end, v + d))
    }, 60)
    return () => clearInterval(id)
  }, [playing, rate, end])
  useEffect(() => { if (t >= end) setPlaying(false) }, [t, end])

  const k = log.samples.length ? indexAt(log.samples, t) : 0
  const s = log.samples[k] as LogSample | undefined
  const trail = useMemo(() => log.samples.slice(0, k + 1), [log, k])
  const pos = useMemo(() => { for (let i = k; i >= 0; i--) { const p = log.samples[i]; if (p.lat != null && p.lon != null) return { p, held: i !== k }; } return null }, [log, k])
  const series = useMemo(() => ({
    alt: log.samples.map((x) => ({ t: x.t, v: x.alt })), spd: log.samples.map((x) => ({ t: x.t, v: x.speed })),
    gapsAlt: coverage(log, 'altitude').segments.filter((g) => !g.ok),
  }), [log])
  const holes = useMemo(() => STREAMS.map((x) => { const c = coverage(log, x.id); return { id: x.id, label: x.label, ratio: c.ratio, gaps: c.segments.filter((g) => !g.ok) } }).filter((x) => x.gaps.length), [log])
  const past = log.events.filter((e) => e.t <= t)
  const current = past.at(-1)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[data-current]')
    if (el && list.current) list.current.scrollTo({ top: el.offsetTop - list.current.clientHeight / 2, behavior: 'smooth' })
  }, [current?.id])
  const missing = s ? STREAMS.filter((x) => x.fields.some((f) => s[f] == null)) : []
  // Waypoints completed: from verified evidence if available, else the simulator's own count.
  const done = s?.done ?? 0
  const marks = ready ? results.filter((r) => r.at != null) : []

  if (!s) return <Empty title="No flight log to replay">Open the mission contract and load a log, or run a scenario.</Empty>
  const toggle = () => { if (t >= end) setT(0); setPlaying(!playing) }
  const jump = (dir: 1 | -1) => {
    const ts = log.events.map((e) => e.t)
    const n = dir > 0 ? ts.find((x) => x > t + 0.01) : ts.filter((x) => x < t - 1).at(-1)
    setT(n ?? (dir > 0 ? end : 0))
  }
  return (
    <>
      <PageHead title="Mission replay">Plays back {upload ? <b className="text-ink">{log.label}</b> : 'the recorded log for the current scenario'}. Missing records stay missing here, so what you see is what verification can use.</PageHead>
      <div className="border-y border-seam bg-hull px-4 pt-4 pb-3 lg:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex items-center gap-1">
            <IconButton label="Previous event" onClick={() => jump(-1)}><SkipBack size={17} /></IconButton>
            <button type="button" onClick={toggle} aria-label={playing ? 'Pause replay' : 'Play replay'} className="grid size-11 place-items-center rounded-full bg-electric text-[#03102a] hover:bg-[#6ba5ff]">{playing ? <Pause size={19} /> : <Play size={19} className="ml-0.5" />}</button>
            <IconButton label="Next event" onClick={() => jump(1)}><SkipForward size={17} /></IconButton>
          </div>
          <p className="text-2xl leading-none font-bold tabular-nums">{clock(t)}<span className="ml-2 text-sm font-normal text-dim">of {clock(end)}</span></p>
          <p className="min-w-0 flex-1 truncate text-sm text-soft">{current?.title}</p>
          <Segmented small label="Playback speed" value={rate} onChange={setRate} options={[0.5, 1, 2, 4, 8].map((r) => ({ value: r, label: `${r}x` }))} />
        </div>
        <div className="mt-4">
          <ConfidenceRibbon samples={log.samples} duration={end} t={t} height={40} events={log.events} label="Confidence over the replay" />
          <input type="range" className="slider mt-2 -ml-2 block w-[calc(100%+1rem)]" min={0} max={end} step={0.5} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)) }} aria-label="Replay position" aria-valuetext={clock(t)} />
          {marks.length > 0 && (
            <div className="relative h-5" aria-label="Verdict positions">
              {marks.map((r) => <button key={r.req.id} type="button" title={`${r.req.id} ${r.req.name}`} aria-label={`Go to ${r.req.name}`} className="absolute -translate-x-1/2" style={{ left: `${(r.at! / end) * 100}%` }} onClick={() => setT(r.at!)}><VerdictIcon verdict={r.verdict} size={15} /></button>)}
            </div>
          )}
          <TimeAxis duration={end} />
          {holes.length > 0 && (
            <div className="mt-2 space-y-1">
              {holes.map((h) => (
                <div key={h.id} className="relative h-4 rounded-[2px] bg-well text-2xs">
                  {h.gaps.map((g) => <span key={g.from} className="hatch absolute inset-y-0 border-x border-warn/60" style={{ left: `${(g.from / end) * 100}%`, width: `${((g.to - g.from) / end) * 100}%` }} />)}
                  <span className="absolute left-1.5 bg-well px-1 leading-4 text-warn">{h.label} not recorded{h.ratio > 0 ? ' in the marked stretch' : ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="console border-t-0 md:grid-cols-[minmax(0,1fr)_350px]">
        <MissionMap mission={mission} trail={trail} done={done} active={s.armed && s.target != null && done < mission.waypoints.length ? s.target : undefined} legend className="h-80 md:h-full md:min-h-[520px]" fitToken={`${mission.id}-${mission.updatedAt}`}
          aircraft={pos ? { lat: pos.p.lat!, lon: pos.p.lon!, heading: s.heading ?? 0, confidence: s.confidence, hacc: s.hacc } : null}
          overlay={pos?.held ? <div className="rounded-[4px] border border-dashed border-warn bg-night/85 px-3 py-2 text-xs text-warn"><b className="block text-sm">Position not recorded</b>Showing the last known position</div> : <div className="rounded-[4px] bg-night/80 px-3 py-2 text-xs"><p className="text-sm font-bold">{s.status ?? (s.mode ? MODE_LABEL[s.mode] : 'Uploaded log')}</p>{s.done != null && <p className="text-soft">{s.done} of {mission.waypoints.length} waypoints complete</p>}</div>} />
        <div className="stack">
          <Panel title="Aircraft at this moment" aside={s.confidence ? <LevelTag level={s.confidence} /> : 'Confidence not recorded'}>
            {s.roll != null && s.pitch != null && s.alt != null && s.speed != null
              ? <FlightDisplay roll={s.roll} pitch={s.pitch} heading={s.heading ?? 0} speed={s.speed} alt={s.alt} />
              : <p className="py-4 text-sm text-warn">Attitude, altitude or speed is not in this log, so the flight display cannot be drawn.</p>}
            <dl className="mt-1 grid grid-cols-2 gap-x-5 text-xs">
              {([['Mode', s.mode ? MODE_LABEL[s.mode] : null], ['Battery', s.battery != null ? `${s.battery.toFixed(0)}%` : null], ['Uncertainty', s.hacc != null ? `${num(s.hacc)} m` : null], ['Satellites', s.sats != null ? String(s.sats) : null]] as const).map(([l, v]) => <div key={l} className="flex justify-between gap-2 border-b border-seam py-1.5"><dt className="text-dim">{l}</dt><dd className={cx('font-bold', v == null && 'text-warn')}>{v ?? 'Not recorded'}</dd></div>)}
            </dl>
            <p className="mt-2 min-h-9 text-xs text-soft">{missing.length ? <span className="text-warn">Missing now: {missing.map((m) => m.label.toLowerCase()).join(', ')}.</span> : s.confidence && LEVEL_INFO[s.confidence].meaning}</p>
          </Panel>
          <Panel title="Events and warnings" bodyClass="pb-2">
            <ul ref={list} className="relative h-52 overflow-y-auto" tabIndex={0} aria-label="Events">
              {log.events.length === 0 && <li className="px-4 py-3 text-sm text-soft">This log contains no events.</li>}
              {log.events.map((e) => (
                <li key={e.id} data-current={e.id === current?.id || undefined}>
                  <button type="button" onClick={() => setT(e.t)} className={cx('flex w-full gap-3 px-4 py-1.5 text-left text-sm hover:bg-raised', e.id === current?.id && 'bg-raised', e.t > t && 'opacity-45')}><span className="w-14 shrink-0 text-xs leading-5 text-dim tabular-nums">{clock(e.t)}</span><Dot color={SEVERITY_COLOR[e.severity]} className="mt-1.5" /><span>{e.title}</span></button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
      <div className="console border-t-0 md:grid-cols-2">
        <Panel title="Altitude" aside={s.alt != null ? `${num(s.alt)} m` : 'Not recorded'} bodyClass="px-2 pb-2"><TelemetryChart name="Altitude" height={150} points={series.alt} unit="m" domain={[0, 'auto']} xDomain={[0, end]} cursor={s.t} gaps={series.gapsAlt} syncId="rp" /></Panel>
        <Panel title="Ground speed" aside={s.speed != null ? `${num(s.speed)} m/s` : 'Not recorded'} bodyClass="px-2 pb-2"><TelemetryChart name="Ground speed" height={150} points={series.spd} unit="m/s" domain={[0, 'auto']} xDomain={[0, end]} cursor={s.t} syncId="rp" /></Panel>
      </div>
    </>
  )
}
