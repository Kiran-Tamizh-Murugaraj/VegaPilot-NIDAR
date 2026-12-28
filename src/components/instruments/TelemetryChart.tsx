import { memo, useMemo } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { clock } from '@/lib/format'

export interface Point { t: number; v: number | null }

export const TelemetryChart = memo(function TelemetryChart({ points, unit, height = 120, step, domain, ticks, tickLabel, limit, limitLabel, cursor, gaps, xDomain, syncId, color = 'var(--color-electric)', digits = 1, name }: {
  points: Point[]; unit: string; name: string; height?: number; step?: boolean; domain?: [number | 'auto', number | 'auto' | ((max: number) => number)]; ticks?: number[]
  tickLabel?: (v: number) => string; limit?: number; limitLabel?: string; cursor?: number; gaps?: { from: number; to: number }[]
  xDomain?: [number, number]; syncId?: string; color?: string; digits?: number
}) {
  const data = useMemo(() => {
    const k = Math.ceil(points.length / 260)
    if (k <= 1) return points
    // keep gap edges when thinning
    return points.filter((p, i) => i % k === 0 || i === points.length - 1 || (p.v == null) !== (points[i - 1]?.v == null))
  }, [points])
  const id = `g-${name.replace(/\W/g, '')}`
  return (
    <div style={{ height }} role="img" aria-label={`${name} over mission time`}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 300, height }}>
        <AreaChart data={data} syncId={syncId} syncMethod="value" margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.24} /><stop offset="1" stopColor={color} stopOpacity={0.02} /></linearGradient></defs>
          <CartesianGrid stroke="var(--color-seam)" vertical={false} />
          <XAxis dataKey="t" type="number" domain={xDomain ?? ['dataMin', 'dataMax']} tickFormatter={(v: number) => clock(v).slice(2)} tick={{ fill: 'var(--color-dim)', fontSize: 11 }} axisLine={{ stroke: 'var(--color-edge)' }} tickLine={false} minTickGap={44} allowDataOverflow />
          <YAxis domain={domain ?? ['auto', 'auto']} ticks={ticks} tickFormatter={tickLabel ?? ((v: number) => String(+v.toFixed(1)))} tick={{ fill: 'var(--color-dim)', fontSize: 11 }} axisLine={false} tickLine={false} width={tickLabel ? 74 : 34} tickCount={4} />
          <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--color-soft)', strokeWidth: 1 }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <div className="rounded-[3px] border border-edge bg-night px-2.5 py-1.5 text-xs shadow-lg">
                <span className="font-bold text-ink tabular-nums">{payload[0].value == null ? 'Not recorded' : tickLabel ? tickLabel(Number(payload[0].value)) : `${Number(payload[0].value).toFixed(digits)} ${unit}`}</span>
                <span className="ml-2 text-dim tabular-nums">{clock(Number(label))}</span>
              </div>
            ) : null} />
          {gaps?.map((g) => <ReferenceArea key={g.from} x1={g.from} x2={g.to} fill="var(--color-warn)" fillOpacity={0.16} stroke="var(--color-warn)" strokeOpacity={0.5} strokeDasharray="3 3" />)}
          <Area dataKey="v" type={step ? 'stepAfter' : 'linear'} stroke={color} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} connectNulls={false} dot={false} activeDot={{ r: 4, stroke: 'var(--color-hull)', strokeWidth: 2 }} baseValue="dataMin" />
          {limit != null && <ReferenceLine y={limit} stroke="var(--color-warn)" strokeDasharray="5 4" ifOverflow="extendDomain" label={limitLabel ? { value: limitLabel, position: 'insideTopLeft', fill: 'var(--color-warn)', fontSize: 11 } : undefined} />}
          {cursor != null && <ReferenceLine x={cursor} stroke="var(--color-ink)" strokeWidth={1.5} />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
})
