import { useEffect, useMemo, useRef, useState } from 'react'
import { TimeAxis } from '@/components/instruments/ConfidenceRibbon'
import { VerdictIcon, cx } from '@/components/ui'
import { STREAMS, coverage } from '@/engine/log'
import { VERDICT_LABEL, clock, recordRef } from '@/lib/format'
import type { EvidenceRef, RecordedLog, Result, StreamId } from '@/types'

const TONE: Record<EvidenceRef['kind'], string> = { supports: 'var(--color-good)', contradicts: 'var(--color-crit)', missing: 'var(--color-warn)' }
const ROW = 50
const GAP = 84

/**
 * Requirement-to-evidence traceability. Each requirement is wired to the log streams its
 * verdict rests on, and the exact stretch of records is marked on that stream's timeline.
 */
export function EvidenceThread({ results, log, selected, onSelect, onOpen }: {
  results: Result[]; log: RecordedLog; selected: string | null; onSelect: (id: string) => void; onOpen: (id: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  const dur = log.samples.at(-1)?.t || 1
  const lanes = useMemo(() => STREAMS.map((s) => ({ ...s, ...coverage(log, s.id) })), [log])
  const left = Math.min(400, Math.max(300, width * 0.34))
  const total = Math.max(results.length * ROW, 360)
  const laneH = total / lanes.length
  const cur = results.find((r) => r.req.id === selected) ?? results[0]
  const laneIndex = (id: StreamId) => lanes.findIndex((l) => l.id === id)
  const compact = width < 860

  const wires = results.flatMap((r, i) => {
    const streams = [...new Map(r.evidence.map((e) => [e.stream, e.kind])).entries()]
    return streams.filter(([s]) => laneIndex(s) >= 0).map(([s, kind]) => {
      const kinds = r.evidence.filter((e) => e.stream === s).map((e) => e.kind)
      const k = kinds.includes('contradicts') ? 'contradicts' : kinds.includes('missing') ? 'missing' : kind
      return { id: r.req.id, key: `${r.req.id}-${s}`, y1: i * ROW + ROW / 2, y2: (laneIndex(s) + 0.5) * laneH, kind: k as EvidenceRef['kind'] }
    })
  })

  return (
    <div ref={box} className="relative">
      <div className={cx('mb-1 grid items-end text-xs text-dim', compact && 'hidden')} style={{ gridTemplateColumns: `${left}px ${GAP}px minmax(0,1fr)` }}>
        <span>Requirement and verdict</span><span /><span>Flight log, by data stream</span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: compact ? '1fr' : `${left}px ${GAP}px minmax(0,1fr)` }}>
        <ul>
          {results.map((r) => {
            const on = r.req.id === cur?.req.id
            return (
              <li key={r.req.id} style={{ height: ROW }} className="py-0.5">
                <button type="button" aria-pressed={on} onMouseEnter={() => onSelect(r.req.id)} onFocus={() => onSelect(r.req.id)} onClick={() => onOpen(r.req.id)}
                  className={cx('flex h-full w-full items-center gap-3 rounded-l-[4px] border px-3 text-left', on ? 'border-edge border-r-electric bg-raised' : 'border-transparent hover:bg-raised')}>
                  <VerdictIcon verdict={r.verdict} size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{r.req.name}</span>
                    <span className="block truncate text-xs text-soft">{VERDICT_LABEL[r.verdict]}: {r.actual}</span>
                  </span>
                  <span className="text-xs text-dim">{r.req.id}</span>
                </button>
              </li>
            )
          })}
        </ul>
        {!compact && (
          <svg width={GAP} height={total} className="overflow-visible" aria-hidden>
            {[...wires].sort((a, b) => Number(a.id === cur?.req.id) - Number(b.id === cur?.req.id)).map((w) => {
              const on = w.id === cur?.req.id
              return <path key={w.key + on} className={on ? 'trace' : undefined} pathLength={1} d={`M0 ${w.y1}C${GAP * 0.55} ${w.y1} ${GAP * 0.45} ${w.y2} ${GAP - 6} ${w.y2}`} fill="none" stroke={on ? TONE[w.kind] : 'var(--color-edge)'} strokeWidth={on ? 2.5 : 1} />
            })}
            {lanes.map((l, i) => {
              const w = wires.find((x) => x.id === cur?.req.id && x.key.endsWith(`-${l.id}`))
              return <circle key={l.id} cx={GAP - 6} cy={(i + 0.5) * laneH} r="4" fill={w ? TONE[w.kind] : 'var(--color-hull)'} stroke={w ? TONE[w.kind] : 'var(--color-edge)'} strokeWidth="1.500" />
            })}
          </svg>
        )}
        <div className={cx(compact && 'mt-6')}>
          {lanes.map((l) => {
            const refs = cur?.evidence.filter((e) => e.stream === l.id) ?? []
            return (
              <div key={l.id} style={{ height: compact ? 52 : laneH }} className={cx('flex flex-col justify-center gap-1 transition-opacity', !refs.length && 'opacity-55')}>
                <div className="flex justify-between gap-3 text-xs">
                  <span className={refs.length ? 'font-bold text-ink' : 'text-soft'}>{l.label}</span>
                  <span className="truncate text-dim">{refs[0] ? `${recordRef(l.id, refs[0].iFrom, refs[0].iTo)}. ${refs[0].note}` : `${Math.round(l.ratio * 100)}% recorded`}</span>
                </div>
                <div className="relative h-4 rounded-[2px] bg-well">
                  {l.segments.map((s) => <span key={s.from} className={cx('absolute inset-y-0', s.ok ? 'bg-[#23406b]' : 'hatch')} style={{ left: `${(s.from / dur) * 100}%`, width: `${((s.to - s.from) / dur) * 100}%` }} title={s.ok ? undefined : `Not recorded, ${clock(s.from)} to ${clock(s.to)}`} />)}
                  {refs.map((e, i) => (
                    <span key={i} title={`${clock(e.from)} to ${clock(e.to)}: ${e.note}`} className="absolute -inset-y-0.5 rounded-[2px] border-2"
                      style={{ left: `${(e.from / dur) * 100}%`, width: `max(5px, ${((e.to - e.from) / dur) * 100}%)`, borderColor: TONE[e.kind], background: `color-mix(in srgb, ${TONE[e.kind]} 32%, transparent)`, borderStyle: e.kind === 'missing' ? 'dashed' : 'solid' }} />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="mt-1 grid" style={{ gridTemplateColumns: compact ? '1fr' : `${left + GAP}px minmax(0,1fr)` }}>
        <div className={cx('flex flex-wrap gap-x-4 gap-y-1 self-center text-xs text-soft', compact && 'order-2 mt-2')}>
          <span className="inline-flex items-center gap-1.5"><i className="h-3 w-4 rounded-[2px] border-2 border-good bg-good/30" />Supports</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-3 w-4 rounded-[2px] border-2 border-crit bg-crit/30" />Contradicts</span>
          <span className="inline-flex items-center gap-1.5"><i className="hatch h-3 w-4 rounded-[2px] border-2 border-dashed border-warn" />Missing or untrusted</span>
        </div>
        <TimeAxis duration={dur} />
      </div>
    </div>
  )
}
