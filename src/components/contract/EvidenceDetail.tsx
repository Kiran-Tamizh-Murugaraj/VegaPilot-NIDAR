import { Clapperboard, Pencil } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { TelemetryChart } from '@/components/instruments/TelemetryChart'
import { Button, Dialog, Illustrative, VerdictTag } from '@/components/ui'
import { STREAMS, streamOf } from '@/engine/log'
import { clock, recordRef } from '@/lib/format'
import type { EvidenceRef, LogSample, RecordedLog, Result } from '@/types'

const KIND = { supports: ['Supports', 'text-good'], contradicts: ['Contradicts', 'text-crit'], missing: ['Missing or untrusted', 'text-warn'] } as const

function cell(v: unknown, f: string) {
  if (v == null) return <span className="text-warn">not recorded</span>
  if (typeof v === 'number') return v.toFixed(f === 'lat' || f === 'lon' ? 6 : f === 'sats' ? 0 : 1)
  return String(v)
}

function Records({ log, e }: { log: RecordedLog; e: EvidenceRef }) {
  const extra = e.stream === 'position' ? ['hacc', 'confidence'] : e.stream === 'navHealth' ? ['sats', 'confidence'] : []
  const fields = [...(STREAMS.some((s) => s.id === e.stream) ? streamOf(e.stream).fields : []), ...extra] as (keyof LogSample)[]
  const rows = useMemo(() => {
    const all = log.samples.filter((s) => s.i >= e.iFrom && s.i <= e.iTo)
    if (all.length <= 6) return all
    // first, last and four between: enough to spot-check the range
    return [0, 1, 2, 3, 4, 5].map((k) => all[Math.round((k / 5) * (all.length - 1))])
  }, [log, e])
  const names: Record<string, string> = { lat: 'Latitude', lon: 'Longitude', alt: 'Altitude (m)', hacc: 'Uncertainty (m)', sats: 'Satellites', confidence: 'Confidence', mode: 'Mode', battery: 'Battery (%)', roll: 'Roll', pitch: 'Pitch' }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-dim"><tr><th className="py-1 pr-3 font-normal">Record</th><th className="py-1 pr-3 font-normal">Time</th>{fields.map((f) => <th key={f} className="py-1 pr-3 font-normal whitespace-nowrap">{names[f] ?? f}</th>)}</tr></thead>
        <tbody>{rows.map((s, k) => <tr key={k} className="border-t border-seam whitespace-nowrap tabular-nums"><td className="py-1 pr-3 text-soft">{recordRef(e.stream, s.i, s.i)}</td><td className="py-1 pr-3">{clock(s.t)}</td>{fields.map((f) => <td key={f} className="py-1 pr-3">{cell(s[f], f)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function EvidenceDetail({ result: r, log, onClose, onEdit }: { result: Result | null; log: RecordedLog; onClose: () => void; onEdit?: (id: string) => void }) {
  const navigate = useNavigate()
  const gaps = r?.evidence.filter((e) => e.kind === 'missing').map((e) => ({ from: e.from, to: e.to })) ?? []
  const pts = r?.series?.points ?? []
  const x0 = pts[0]?.t ?? 0, x1 = pts.at(-1)?.t ?? 1
  return (
    <Dialog side open={r != null} onClose={onClose} title={r ? `${r.req.id}: ${r.req.name}` : ''} width="max-w-2xl"
      footer={r && <>
        {onEdit && <Button onClick={() => onEdit(r.req.id)}><Pencil size={14} />Edit requirement</Button>}
        <Button variant="primary" disabled={r.at == null} onClick={() => navigate(`/replay?t=${Math.max(0, Math.floor(r.at! - 3))}`)}><Clapperboard size={15} />Replay this moment</Button>
      </>}>
      {r && (
        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2"><VerdictTag verdict={r.verdict} />{!r.req.confirmed && <Illustrative>Illustrative tolerance, check the rulebook</Illustrative>}</div>
            <p className="mt-3 text-base">{r.reason}</p>
          </div>
          <dl className="grid grid-cols-[8.500rem_1fr] gap-y-2 border-y border-seam py-4 text-sm">
            {[['Expected', r.expected], ['Actual', r.actual], ['Tolerance', r.toleranceText], ['Method', r.method], ['Evidence source', `${r.source}, from ${log.label}`], ['Timestamp', clock(r.at)]].map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-dim">{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          {r.series && pts.length > 1 && (
            <div>
              <h3 className="mb-1 text-sm font-bold">{r.series.label}</h3>
              <TelemetryChart name={r.series.label} height={190} points={pts} unit={r.series.unit} domain={[0, 'auto']} limit={r.series.limit} limitLabel={`${r.series.limitKind === 'max' ? 'Limit' : 'Minimum'} ${r.series.limit} ${r.series.unit}`}
                gaps={gaps.filter((g) => g.to > x0 && g.from < x1).map((g) => ({ from: Math.max(g.from, x0), to: Math.min(g.to, x1) }))} />
              {gaps.length > 0 && <p className="mt-1 text-xs text-soft">Shaded stretches are missing or untrusted. They count neither for nor against the requirement.</p>}
            </div>
          )}
          <div>
            <h3 className="mb-2 text-sm font-bold">Log records behind this verdict</h3>
            {r.evidence.length === 0 && <p className="text-sm text-soft">No log records apply to this requirement.</p>}
            <ul className="space-y-4">
              {r.evidence.slice(0, 8).map((e, i) => (
                <li key={i} className="rounded-[4px] border border-seam bg-well px-3 py-2.5">
                  <div className="mb-1 flex flex-wrap justify-between gap-2 text-sm">
                    <span><b className={KIND[e.kind][1]}>{KIND[e.kind][0]}</b><span className="ml-2">{e.note}</span></span>
                    <span className="text-xs text-dim tabular-nums">{recordRef(e.stream, e.iFrom, e.iTo)}, {clock(e.from)} to {clock(e.to)}</span>
                  </div>
                  <Records log={log} e={e} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Dialog>
  )
}
