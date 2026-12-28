import L from 'leaflet'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents, ZoomControl } from 'react-leaflet'
import { LEVEL_COLOR, Segmented, cx } from '@/components/ui'
import { fromLocal } from '@/lib/geo'
import { useStore } from '@/store/useStore'
import type { Confidence, LogSample, Mission, Sample, Waypoint } from '@/types'

type Base = 'grid' | 'street' | 'satellite'
type P = { lat: number; lon: number }

/** Metric grid drawn locally, so the map works with no network at the venue. */
function MetricGrid({ launch, quiet }: { launch: P; quiet: boolean }) {
  const map = useMap()
  useEffect(() => {
    const g = L.layerGroup()
    const renderer = L.canvas({ padding: 0.5 })
    const ll = (x: number, y: number) => { const p = fromLocal(launch, x, y); return [p.lat, p.lon] as L.LatLngTuple }
    const R = 1200
    if (!quiet) for (let v = -R; v <= R; v += 25) {
      const major = v % 100 === 0
      const style = { renderer, color: major ? '#1f3558' : '#12223c', weight: 1, interactive: false }
      L.polyline([ll(v, -R), ll(v, R)], style).addTo(g)
      L.polyline([ll(-R, v), ll(R, v)], style).addTo(g)
    }
    for (const r of [100, 200, 300]) {
      L.circle([launch.lat, launch.lon], { radius: r, renderer, color: '#3b5b8f', weight: 1, dashArray: '2 6', fill: false, interactive: false }).addTo(g)
      L.marker(ll(0, -r), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'map-label', html: `${r} m`, iconSize: [40, 14], iconAnchor: [-6, 7] }) }).addTo(g)
    }
    g.addTo(map)
    return () => { g.remove() }
  }, [map, launch, quiet])
  return null
}

function wpIcon(n: number, state: 'done' | 'active' | 'todo', selected: boolean) {
  const c = state === 'done' ? '#34c77b' : state === 'active' ? '#35d0e6' : '#a9b9d4'
  const fill = state === 'done' ? '#34c77b' : '#081020'
  return L.divIcon({
    className: '', iconSize: [30, 30], iconAnchor: [15, 15],
    html: `<svg width="30" height="30" viewBox="0 0 30 30">${selected ? '<circle cx="15" cy="15" r="14" fill="none" stroke="#fff" stroke-width="1.5"/>' : ''}<path d="M15 4l11 11-11 11L4 15z" fill="${fill}" stroke="${c}" stroke-width="2"/><text x="15" y="19" text-anchor="middle" font-family="B612" font-weight="700" font-size="11" fill="${state === 'done' ? '#04150c' : '#e8eef8'}">${n}</text></svg>`,
  })
}
const launchIcon = L.divIcon({
  className: '', iconSize: [26, 26], iconAnchor: [13, 13],
  html: '<svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="11" fill="#081020" stroke="#4a90ff" stroke-width="2"/><path d="M9 7.500v11M17 7.500v11M9 13h8" stroke="#e8eef8" stroke-width="2.200"/></svg>',
})

function Aircraft({ at }: { at: P & { heading: number; confidence: Confidence | null; hacc?: number | null } }) {
  const map = useMap()
  const m = useRef<L.Marker | null>(null)
  const c = useRef<L.Circle | null>(null)
  useEffect(() => {
    const icon = L.divIcon({
      className: '', iconSize: [44, 44], iconAnchor: [22, 22],
      html: '<svg width="44" height="44" viewBox="0 0 44 44"><g class="craft"><path d="M22 3l5 8H17z" fill="#35d0e6"/><path d="M13 13l18 18M31 13L13 31" stroke="#e8eef8" stroke-width="2.500"/><g fill="#081020" stroke="#35d0e6" stroke-width="1.800"><circle cx="12" cy="12" r="6"/><circle cx="32" cy="12" r="6"/><circle cx="12" cy="32" r="6"/><circle cx="32" cy="32" r="6"/></g><rect x="17" y="17" width="10" height="10" rx="2" fill="#e8eef8"/></g></svg>',
    })
    c.current = L.circle([at.lat, at.lon], { radius: 1, weight: 1.5, fillOpacity: 0.16, interactive: false }).addTo(map)
    m.current = L.marker([at.lat, at.lon], { icon, zIndexOffset: 1000, interactive: false, keyboard: false }).addTo(map)
    return () => { m.current?.remove(); c.current?.remove() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])
  useEffect(() => {
    m.current?.setLatLng([at.lat, at.lon])
    const g = m.current?.getElement()?.querySelector<SVGGElement>('.craft')
    g?.setAttribute('transform', `rotate(${at.heading} 22 22)`)
    const color = at.confidence ? { HIGH: '#34c77b', DEGRADED: '#f2b632', LOW: '#f5813f', LOST: '#f7626a' }[at.confidence] : '#8397b8'
    c.current?.setLatLng([at.lat, at.lon]).setRadius(Math.max(1, at.hacc ?? 1)).setStyle({ color, fillColor: color })
  })
  return null
}

function Fit({ mission, token }: { mission: Mission; token: string }) {
  const map = useMap()
  useEffect(() => {
    const pts = [mission.launch, ...mission.waypoints].filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => [p.lat, p.lon] as L.LatLngTuple)
    const fit = () => {
      map.invalidateSize()
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [46, 46], animate: false })
      else map.setView(pts[0], 17, { animate: false })
    }
    fit()
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(map.getContainer())
    return () => ro.disconnect()
    // Refit only when asked to, never while a waypoint is being dragged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, token])
  return null
}

function ClickToAdd({ onAdd }: { onAdd: (p: P) => void }) {
  useMapEvents({ click: (e) => onAdd({ lat: e.latlng.lat, lon: e.latlng.lng }) })
  return null
}

/** Flown path, coloured by the confidence in force when each part was flown. */
const Trail = memo(function Trail({ samples }: { samples: (Sample | LogSample)[] }) {
  const parts = useMemo(() => {
    const out: { level: Confidence | null; pts: L.LatLngTuple[] }[] = []
    let broke = true
    for (const s of samples) {
      if (s.lat == null || s.lon == null) { broke = true; continue }
      const last = out[out.length - 1]
      const p: L.LatLngTuple = [s.lat, s.lon]
      if (!last || broke || last.level !== s.confidence) {
        out.push({ level: s.confidence, pts: !broke && last ? [last.pts[last.pts.length - 1], p] : [p] })
      } else last.pts.push(p)
      broke = false
    }
    return out
  }, [samples])
  return <>{parts.map((p, i) => <Polyline key={`${i}-${p.level}`} positions={p.pts} pathOptions={{ color: p.level ? resolve(p.level) : '#8397b8', weight: 3.5 }} interactive={false} />)}</>
})
const resolve = (l: Confidence) => ({ HIGH: '#34c77b', DEGRADED: '#f2b632', LOW: '#f5813f', LOST: '#f7626a' })[l]

interface Handlers { onMove?: (id: string, p: P) => void; onSelect?: (id: string) => void }

/** Memoised: telemetry re-renders the map ten times a second, and a new position or icon would cancel a drag. */
const WaypointMarker = memo(function WaypointMarker({ w, n, state, selected, draggable, handlers }: {
  w: Waypoint; n: number; state: 'done' | 'active' | 'todo'; selected: boolean; draggable: boolean; handlers: React.RefObject<Handlers>
}) {
  const icon = useMemo(() => wpIcon(n, state, selected), [n, state, selected])
  const position = useMemo((): L.LatLngTuple => [w.lat, w.lon], [w.lat, w.lon])
  const events = useMemo(() => ({
    click: () => handlers.current.onSelect?.(w.id),
    dragend: (e: L.DragEndEvent) => { const p = (e.target as L.Marker).getLatLng(); handlers.current.onSelect?.(w.id); handlers.current.onMove?.(w.id, { lat: p.lat, lon: p.lng }) },
  }), [handlers, w.id])
  if (!Number.isFinite(w.lat) || !Number.isFinite(w.lon)) return null
  return <Marker position={position} icon={icon} draggable={draggable} alt={`Waypoint ${n}`} eventHandlers={events}><Tooltip>{`WP${n}: ${w.alt} m, hold ${w.hold} s`}</Tooltip></Marker>
})

export function MissionMap({ mission, trail, aircraft, done = 0, active, onAdd, onMove, onSelect, selected, className, fitToken, overlay, legend }: {
  mission: Mission; trail?: (Sample | LogSample)[]; aircraft?: (P & { heading: number; confidence: Confidence | null; hacc?: number | null }) | null
  done?: number; active?: number; onAdd?: (p: P) => void; onMove?: (id: string, p: P) => void; onSelect?: (id: string) => void; selected?: string | null
  className?: string; fitToken?: string; overlay?: React.ReactNode; legend?: boolean
}) {
  const [base, setBase] = useState<Base>('grid')
  const toast = useStore((s) => s.toast)
  const warned = useRef(false)
  const handlers = useRef<Handlers>({})
  useEffect(() => { handlers.current = { onMove, onSelect } })
  const route = useMemo(() => [mission.launch, ...mission.waypoints, ...(mission.waypoints.length ? [mission.launch] : [])]
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => [p.lat, p.lon] as L.LatLngTuple), [mission])
  const field = useMemo(() => [[-150, -45], [235, -45], [235, 250], [-150, 250]].map(([x, y]) => { const p = fromLocal(mission.launch, x, y); return [p.lat, p.lon] as L.LatLngTuple }), [mission.launch])
  const tileError = () => {
    if (warned.current) return
    warned.current = true
    setBase('grid')
    toast('warn', 'Map tiles unavailable', 'No connection to the tile server. The offline grid is shown instead.')
  }
  return (
    <div className={cx('relative isolate min-h-0 overflow-hidden', `map-${base}`, className)}>
      <MapContainer center={[mission.launch.lat, mission.launch.lon]} zoom={17} zoomSnap={0.25} maxZoom={20} zoomControl={false} className={cx('h-full w-full', onAdd && '!cursor-crosshair')}>
        <ZoomControl position="bottomright" />
        {base === 'street' && <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxNativeZoom={19} maxZoom={20} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' eventHandlers={{ tileerror: tileError }} />}
        {base === 'satellite' && <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxNativeZoom={18} maxZoom={20} attribution="Imagery &copy; Esri, Maxar, Earthstar Geographics" eventHandlers={{ tileerror: tileError }} />}
        <MetricGrid launch={mission.launch} quiet={base !== 'grid'} />
        <Polygon positions={field} interactive={false} pathOptions={{ color: '#4a90ff', opacity: 0.45, weight: 1, dashArray: '8 6', fillOpacity: 0.03 }} />
        <Polyline positions={route} interactive={false} pathOptions={{ color: '#a9b9d4', weight: 1.5, dashArray: '6 6', opacity: 0.8 }} />
        {trail && <Trail samples={trail} />}
        <Marker position={[mission.launch.lat, mission.launch.lon]} icon={launchIcon} alt="Launch point"><Tooltip>Launch point</Tooltip></Marker>
        {mission.waypoints.map((w, i) => (
          <WaypointMarker key={w.id} w={w} n={i + 1} state={i < done ? 'done' : i + 1 === active ? 'active' : 'todo'} selected={w.id === selected} draggable={!!onMove} handlers={handlers} />
        ))}
        {aircraft && <Aircraft at={aircraft} />}
        {onAdd && <ClickToAdd onAdd={onAdd} />}
        <Fit mission={mission} token={fitToken ?? mission.id} />
      </MapContainer>
      <div className="absolute top-3 right-3 z-[500]">
        <Segmented small label="Map base layer" value={base} onChange={(b) => { warned.current = false; setBase(b) }} options={[{ value: 'grid', label: 'Grid' }, { value: 'street', label: 'Street' }, { value: 'satellite', label: 'Satellite' }]} />
      </div>
      {overlay && <div className="pointer-events-none absolute top-3 left-3 z-[500] max-w-[60%]">{overlay}</div>}
      {legend && (
        <div className="pointer-events-none absolute bottom-2 left-3 z-[500] flex gap-3 rounded-[3px] bg-night/80 px-2 py-1 text-2xs text-soft">
          <span>Path colour is confidence</span>
          {(['HIGH', 'DEGRADED', 'LOW'] as const).map((l) => <span key={l} className="inline-flex items-center gap-1"><i className="h-1 w-3 rounded-full" style={{ background: LEVEL_COLOR[l] }} />{l}</span>)}
        </div>
      )}
    </div>
  )
}
