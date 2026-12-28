import { memo } from 'react'

/** Attitude, speed tape, altitude tape and heading strip, in primary-flight-display order. */
export const FlightDisplay = memo(function FlightDisplay({ roll, pitch, heading, speed, alt, targetAlt, stale }: {
  roll: number; pitch: number; heading: number; speed: number; alt: number; targetAlt?: number; stale?: boolean
}) {
  const PX = 3.6
  const card = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const tape = (v: number, step: number, per: number, side: 'l' | 'r', x: number, w: number) => {
    const base = Math.round(v / step) * step
    return Array.from({ length: 9 }, (_, i) => base + (i - 4) * step).filter((n) => n >= 0).map((n) => {
      const y = 112 - (n - v) * per
      return y < 16 || y > 208 ? null : (
        <g key={n}>
          <line x1={side === 'l' ? x + w - 7 : x} x2={side === 'l' ? x + w : x + 7} y1={y} y2={y} stroke="#a9b9d4" strokeWidth="1" />
          <text x={side === 'l' ? x + w - 11 : x + 11} y={y + 3.5} textAnchor={side === 'l' ? 'end' : 'start'} fontSize="10" fill="#a9b9d4">{n}</text>
        </g>
      )
    })
  }
  return (
    <svg viewBox="0 0 340 254" className="block w-full" role="img" style={{ opacity: stale ? 0.4 : 1 }}
      aria-label={`Roll ${roll.toFixed(0)} degrees, pitch ${pitch.toFixed(0)} degrees, heading ${heading.toFixed(0)} degrees, speed ${speed.toFixed(1)} metres per second, altitude ${alt.toFixed(1)} metres`}>
      <defs>
        <clipPath id="pfd-att"><rect x="58" y="12" width="224" height="200" rx="3" /></clipPath>
        <clipPath id="pfd-hdg"><rect x="58" y="218" width="224" height="30" rx="2" /></clipPath>
        <linearGradient id="pfd-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f2f63" /><stop offset="1" stopColor="#2f74cf" /></linearGradient>
        <linearGradient id="pfd-gnd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d5138" /><stop offset="1" stopColor="#33271d" /></linearGradient>
      </defs>
      <g clipPath="url(#pfd-att)">
        <g transform={`rotate(${-roll} 170 112) translate(0 ${pitch * PX})`}>
          <rect x="-130" y="-288" width="600" height="400" fill="url(#pfd-sky)" />
          <rect x="-130" y="112" width="600" height="400" fill="url(#pfd-gnd)" />
          <line x1="-130" x2="470" y1="112" y2="112" stroke="#fff" strokeWidth="1.500" />
          {[-20, -15, -10, -5, 5, 10, 15, 20].map((d) => {
            const w = d % 10 === 0 ? 34 : 18
            return (
              <g key={d} stroke="#fff" strokeOpacity="0.85">
                <line x1={170 - w} x2={170 + w} y1={112 - d * PX} y2={112 - d * PX} strokeWidth="1.200" />
                {d % 10 === 0 && <text x={170 + w + 5} y={115.5 - d * PX} fontSize="9" fill="#fff" stroke="none">{Math.abs(d)}</text>}
              </g>
            )
          })}
        </g>
        <g stroke="#fff" strokeOpacity="0.8" fill="none">
          {[-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60].map((a) => <line key={a} x1="170" x2="170" y1="24" y2={a % 30 === 0 ? 33 : 29} transform={`rotate(${a} 170 112)`} strokeWidth="1.300" />)}
        </g>
        <path d="M170 35l-5.500 8h11z" fill="#f2b632" transform={`rotate(${-roll} 170 112)`} />
        <path d="M116 112h32l9 9M224 112h-32l-9 9" stroke="#f2b632" strokeWidth="3.500" fill="none" strokeLinejoin="round" />
        <circle cx="170" cy="112" r="2.500" fill="#f2b632" />
      </g>
      <g>
        <rect x="4" y="12" width="50" height="200" rx="3" fill="#081020" stroke="#1a2b48" />
        {tape(speed, 2, 11, 'l', 4, 50)}
        <path d="M6 101h38l8 11-8 11H6z" fill="#060b16" stroke="#35d0e6" />
        <text x="25" y="116.500" textAnchor="middle" fontSize="13" fontWeight="700" fill="#e8eef8">{speed.toFixed(1)}</text>
        <rect x="286" y="12" width="50" height="200" rx="3" fill="#081020" stroke="#1a2b48" />
        {tape(alt, 5, 5, 'r', 286, 50)}
        {targetAlt != null && Math.abs(targetAlt - alt) < 19 && <path d={`M286 ${112 - (targetAlt - alt) * 5 - 5}h5v3l-3 2 3 2v3h-5z`} fill="#4a90ff" />}
        <path d="M334 101h-38l-8 11 8 11h38z" fill="#060b16" stroke="#35d0e6" />
        <text x="315" y="116.500" textAnchor="middle" fontSize="13" fontWeight="700" fill="#e8eef8">{alt.toFixed(1)}</text>
        <text x="29" y="232" textAnchor="middle" fontSize="9.500" fill="#8397b8">Speed</text>
        <text x="29" y="244" textAnchor="middle" fontSize="9.500" fill="#8397b8">m/s</text>
        <text x="311" y="232" textAnchor="middle" fontSize="9.500" fill="#8397b8">Altitude</text>
        <text x="311" y="244" textAnchor="middle" fontSize="9.500" fill="#8397b8">m</text>
      </g>
      <g clipPath="url(#pfd-hdg)">
        <rect x="58" y="218" width="224" height="30" fill="#081020" />
        {Array.from({ length: 13 }, (_, i) => Math.round(heading / 15) * 15 + (i - 6) * 15).map((d) => {
          const x = 170 + (d - heading) * 1.9
          const n = ((d % 360) + 360) % 360
          return (
            <g key={d}>
              <line x1={x} x2={x} y1="218" y2={n % 45 === 0 ? 226 : 222} stroke="#a9b9d4" />
              {n % 45 === 0 && <text x={x} y="240" textAnchor="middle" fontSize="11" fontWeight="700" fill="#e8eef8">{card[n / 45]}</text>}
            </g>
          )
        })}
        <path d="M170 224l-5-6h10z" fill="#35d0e6" />
        <rect x="153" y="228" width="34" height="18" fill="#060b16" stroke="#35d0e6" />
        <text x="170" y="241.500" textAnchor="middle" fontSize="12" fontWeight="700" fill="#e8eef8">{String(Math.round(heading) % 360).padStart(3, '0')}</text>
      </g>
    </svg>
  )
})
