import { useMemo, useRef } from 'react'
import { LEVEL_COLOR, SEVERITY_COLOR, cx } from '@/components/ui'
import { clock } from '@/lib/format'
import type { Confidence, FlightEvent, LogSample, Sample } from '@/types'

const H: Record<Confidence, number> = { HIGH: 1, DEGRADED: 0.7, LOW: 0.42, LOST: 0.18 }

/**
 * The whole flight as one stepped band. Height and colour both carry the level,
 * so it reads without colour. Reused by the clock bar, dashboard, replay and report.
 */
export function ConfidenceRibbon({ samples, duration, t, height = 28, events, onSeek, className, label = 'Navigation confidence over the flight', upTo }: {
  samples: (Sample | LogSample)[]; duration: number; t?: number; height?: number; events?: FlightEvent[]
  onSeek?: (t: number) => void; className?: string; label?: string; upTo?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const runs = useMemo(() => {
    const out: { from: number; to: number; level: Confidence | null }[] = []
    for (const s of samples) {
      const last = out[out.length - 1]
      if (last && last.level === s.confidence) last.to = s.t
      else {
        if (last) last.to = s.t
        out.push({ from: s.t, to: s.t, level: s.confidence })
      }
    }
    return out
  }, [samples])
  const limit = upTo ?? duration
  const pct = (v: number) => `${(Math.min(v, duration) / duration) * 100}%`
  const at = (e: { clientX: number }) => {
    const r = ref.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration
  }
  return (
    <div ref={ref} className={cx('relative w-full touch-none rounded-[2px] bg-well', onSeek && 'cursor-pointer', className)} style={{ height }}
      role={onSeek ? 'slider' : 'img'} aria-label={label} tabIndex={onSeek ? 0 : undefined}
      aria-valuemin={onSeek ? 0 : undefined} aria-valuemax={onSeek ? Math.round(duration) : undefined}
      aria-valuenow={onSeek ? Math.round(t ?? 0) : undefined} aria-valuetext={onSeek ? clock(t ?? 0) : undefined}
      onPointerDown={onSeek && ((e) => { e.currentTarget.setPointerCapture(e.pointerId); onSeek(at(e)) })}
      onPointerMove={onSeek && ((e) => { if (e.buttons) onSeek(at(e)) })}
      onKeyDown={onSeek && ((e) => {
        const step = { ArrowRight: 2, ArrowLeft: -2, PageUp: 15, PageDown: -15 }[e.key]
        if (step) { e.preventDefault(); onSeek((t ?? 0) + step) }
      })}>
      {runs.filter((r) => r.from < limit).map((r) => (
        <div key={r.from} className={cx('absolute bottom-0', !r.level && 'hatch h-full')}
          style={{ left: pct(r.from), width: `calc(${pct(Math.min(r.to, limit) - r.from)} + 0.5px)`, ...(r.level ? { height: `${H[r.level] * 100}%`, background: `color-mix(in srgb, ${LEVEL_COLOR[r.level]} 62%, var(--color-well))`, borderTop: `2px solid ${LEVEL_COLOR[r.level]}` } : {}) }} />
      ))}
      {events?.filter((e) => e.seenAt <= limit).map((e) => (
        <span key={e.id} title={`${clock(e.t)} ${e.title}`} className="absolute -bottom-1.5 h-1 w-[3px] -translate-x-1/2 rounded-[1px]" style={{ left: pct(e.t), background: SEVERITY_COLOR[e.severity] }} />
      ))}
      {t != null && <span className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-ink" style={{ left: pct(t) }} />}
    </div>
  )
}

export function TimeAxis({ duration }: { duration: number }) {
  const step = duration > 400 ? 60 : 30
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step).filter((v) => duration - v > step * 0.4 || v === 0)
  return (
    <div className="relative h-4 text-2xs text-dim tabular-nums" aria-hidden>
      {ticks.map((v, i) => <span key={v} className={cx('absolute', v > 0 && '-translate-x-1/2', i % 2 === 1 && 'max-sm:hidden')} style={{ left: `${(v / duration) * 100}%` }}>{clock(v)}</span>)}
    </div>
  )
}
