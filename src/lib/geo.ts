const R = 111_320

export function toLocal(origin: { lat: number; lon: number }, p: { lat: number; lon: number }) {
  return {
    x: (p.lon - origin.lon) * R * Math.cos((origin.lat * Math.PI) / 180),
    y: (p.lat - origin.lat) * R,
  }
}

export function fromLocal(origin: { lat: number; lon: number }, x: number, y: number) {
  return {
    lat: origin.lat + y / R,
    lon: origin.lon + x / (R * Math.cos((origin.lat * Math.PI) / 180)),
  }
}

export function distance(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const d = toLocal(a, b)
  return Math.hypot(d.x, d.y)
}

export function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k
}

export function lerpAngle(a: number, b: number, k: number) {
  const d = ((b - a + 540) % 360) - 180
  return (a + d * k + 360) % 360
}

export function routeLength(launch: { lat: number; lon: number }, wps: { lat: number; lon: number }[]) {
  if (!wps.length) return 0
  const pts = [launch, ...wps, launch]
  return pts.slice(1).reduce((sum, p, i) => sum + distance(pts[i], p), 0)
}
