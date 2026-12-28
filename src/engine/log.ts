import { ConfidenceGrader } from './confidence'
import type { Flight, LogSample, Omissions, RecordedLog, StreamId } from '@/types'

/** Longest silence between two records that still counts as continuous evidence. */
export const MAX_GAP = 1.5

export const STREAMS: { id: StreamId; label: string; fields: (keyof LogSample)[]; describes: string }[] = [
  { id: 'position', label: 'Position', fields: ['lat', 'lon'], describes: 'Latitude and longitude' },
  { id: 'altitude', label: 'Altitude', fields: ['alt'], describes: 'Height above launch' },
  { id: 'navHealth', label: 'Navigation health', fields: ['hacc'], describes: 'Uncertainty, GNSS fix, satellites' },
  { id: 'mode', label: 'Flight mode', fields: ['mode'], describes: 'Mode-change records' },
  { id: 'battery', label: 'Battery', fields: ['battery'], describes: 'Remaining charge' },
  { id: 'attitude', label: 'Attitude', fields: ['roll', 'pitch'], describes: 'Roll and pitch' },
]
export const streamOf = (id: StreamId) => STREAMS.find((s) => s.id === id)!

/** The recorded log is what verification may use. It can lack fields the live display showed. */
export function recordLog(flight: Flight, omit: Omissions): RecordedLog {
  const notes: string[] = []
  const gap = flight.focus
    ? { from: flight.focus.from + 9, to: flight.focus.from + 23, wp: flight.focus.wp }
    : { from: flight.duration * 0.4, to: flight.duration * 0.5, wp: 0 }
  if (omit.position) notes.push(`Position records missing for ${Math.round(gap.to - gap.from)} s${gap.wp ? ` during the WP${gap.wp} hold` : ''}.`)
  if (omit.mode) notes.push('Flight-mode records were not written to the log.')
  if (omit.battery) notes.push('Battery records stop before landing.')
  if (omit.navHealth) notes.push('Navigation-health records were not written to the log.')
  const batteryEnd = flight.duration * 0.7

  const samples = flight.samples.map((s): LogSample => ({
    ...s,
    ...(omit.position && s.t >= gap.from && s.t <= gap.to ? { lat: null, lon: null } : null),
    ...(omit.mode ? { mode: null } : null),
    ...(omit.battery && s.t > batteryEnd ? { battery: null, voltage: null } : null),
    ...(omit.navHealth ? { hacc: null, sats: null, fix: null, confidence: null } : null),
  }))
  const events = flight.events.filter((e) =>
    !(omit.mode && e.kind === 'mode') && !(omit.navHealth && (e.kind === 'confidence' || e.kind === 'gnss')) &&
    !(omit.battery && e.kind === 'battery' && e.t > batteryEnd))
  return { label: 'Simulated flight log', origin: 'simulation', samples, events, notes }
}

export interface Segment { from: number; to: number; ok: boolean; iFrom: number; iTo: number }

/** Splits a stream into recorded and missing stretches. */
export function coverage(log: RecordedLog, id: StreamId): { segments: Segment[]; ratio: number } {
  const fields = streamOf(id).fields
  const segments: Segment[] = []
  let ok = 0
  log.samples.forEach((s, k) => {
    const good = fields.every((f) => s[f] != null)
    const prev = log.samples[k - 1]
    if (prev && s.t - prev.t > MAX_GAP) {
      segments.push({ from: prev.t, to: s.t, ok: false, iFrom: prev.i, iTo: s.i })
    }
    if (good) ok++
    const last = segments[segments.length - 1]
    if (last && last.ok === good && !(prev && s.t - prev.t > MAX_GAP)) {
      last.to = s.t
      last.iTo = s.i
    } else segments.push({ from: prev && s.t - prev.t <= MAX_GAP ? prev.t : s.t, to: s.t, ok: good, iFrom: s.i, iTo: s.i })
  })
  return { segments, ratio: log.samples.length ? ok / log.samples.length : 0 }
}

// Upload parsing

export class LogFormatError extends Error {}

const ALIASES: Record<string, keyof LogSample> = {
  t: 't', time: 't', time_s: 't', timestamp_s: 't',
  lat: 'lat', latitude: 'lat', lon: 'lon', lng: 'lon', longitude: 'lon',
  alt: 'alt', altitude: 'alt', altitude_m: 'alt',
  speed: 'speed', ground_speed: 'speed', heading: 'heading', roll: 'roll', pitch: 'pitch', yaw: 'yaw',
  battery: 'battery', battery_pct: 'battery', voltage: 'voltage', signal: 'signal',
  sats: 'sats', satellites: 'sats', hacc: 'hacc', position_uncertainty: 'hacc', fix: 'fix', mode: 'mode', armed: 'armed',
}
const MODES = new Set(['STABILISE', 'ALT_HOLD', 'POS_HOLD', 'AUTO', 'RTL', 'LAND'])
export const EXPORT_FIELDS = ['t', 'lat', 'lon', 'alt', 'speed', 'heading', 'roll', 'pitch', 'yaw', 'battery', 'voltage', 'signal', 'sats', 'hacc', 'fix', 'mode', 'armed'] as const

function splitCsv(line: string) {
  return line.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'))
}

const RANGE: Partial<Record<keyof LogSample, [number, number]>> = {
  lat: [-90, 90], lon: [-180, 180], alt: [-500, 20000], battery: [0, 100], hacc: [0, 1e6], sats: [0, 200],
}

function convert(key: keyof LogSample, raw: unknown): unknown {
  if (raw == null || raw === '' || String(raw).toLowerCase() === 'null' || String(raw).toLowerCase() === 'nan') return null
  if (key === 'mode') {
    const m = String(raw).toUpperCase().replace(/[\s-]+/g, '_')
    return MODES.has(m) ? m : null
  }
  if (key === 'fix' || key === 'armed') {
    const v = String(raw).toLowerCase()
    return v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : null
  }
  if (typeof raw === 'boolean') return null
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  const r = RANGE[key]
  return r && (n < r[0] || n > r[1]) ? null : n
}

/** Parses a JSON or CSV flight log. Throws LogFormatError with a message the operator can act on. */
export function parseLog(name: string, text: string): RecordedLog {
  const ext = name.toLowerCase().split('.').pop()
  if (ext !== 'json' && ext !== 'csv') {
    throw new LogFormatError(`"${name}" is not supported. Upload a .json or .csv flight log.`)
  }
  let rows: Record<string, unknown>[]
  if (ext === 'json') {
    let data: unknown
    try { data = JSON.parse(text) } catch { throw new LogFormatError('This file is not valid JSON. Export the log again and retry.') }
    const list = Array.isArray(data) ? data : (data as { samples?: unknown } | null)?.samples
    if (!Array.isArray(list)) throw new LogFormatError('No records found. The JSON must be a list of records or contain a "samples" list.')
    if (list.some((r) => r == null || typeof r !== 'object')) throw new LogFormatError('Every entry in "samples" must be an object with named fields.')
    rows = list as Record<string, unknown>[]
  } else {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'))
    if (lines.length < 2) throw new LogFormatError('The CSV needs a header row and at least one record.')
    const head = splitCsv(lines[0])
    rows = lines.slice(1).map((l) => {
      const c = splitCsv(l)
      return Object.fromEntries(head.map((h, i) => [h, c[i]]))
    })
  }

  const seen = new Set<keyof LogSample>()
  const blank: Omit<LogSample, 'i' | 't'> = {
    lat: null, lon: null, alt: null, speed: null, heading: null, roll: null, pitch: null, yaw: null, battery: null,
    voltage: null, signal: null, link: null, fix: null, sats: null, hacc: null, confidence: null, mode: null,
    armed: null, status: null, target: null, done: null, dist: null,
  }
  const samples: LogSample[] = []
  let skipped = 0
  for (const row of rows) {
    const s: Record<string, unknown> = { ...blank }
    for (const [k, v] of Object.entries(row)) {
      const key = ALIASES[k.trim().toLowerCase()]
      if (!key) continue
      const val = convert(key, v)
      if (val != null) seen.add(key)
      s[key] = val
    }
    if (typeof s.t !== 'number') { skipped++; continue }
    samples.push(s as LogSample)
  }
  if (!seen.has('t')) throw new LogFormatError('No time column found. Add a "t" column with seconds since the start of the log.')
  if (samples.length < 10) throw new LogFormatError(`Only ${samples.length} usable records found. At least 10 are needed.`)
  for (let k = 1; k < samples.length; k++) {
    if (samples[k].t <= samples[k - 1].t) {
      throw new LogFormatError(`Time does not increase at record ${k + 1}. Sort the log by time and remove duplicates.`)
    }
  }
  const t0 = samples[0].t
  const grader = new ConfidenceGrader()
  samples.forEach((s, i) => {
    s.i = i
    s.t -= t0
    s.confidence = s.hacc == null ? null : grader.update(s.t, s.hacc, s.fix)
  })

  const events: RecordedLog['events'] = []
  let lastMode = null as LogSample['mode']
  for (const s of samples) {
    if (s.mode && s.mode !== lastMode) {
      events.push({ id: `u${events.length}`, t: s.t, seenAt: s.t, kind: 'mode', severity: 'info', title: `Mode record: ${s.mode}`, detail: 'Derived from the uploaded log.', mode: s.mode })
      lastMode = s.mode
    }
  }
  const notes: string[] = []
  const missing = STREAMS.filter((st) => !st.fields.every((f) => seen.has(f)))
  if (missing.length) notes.push(`Not in this file: ${missing.map((m) => m.label.toLowerCase()).join(', ')}. Requirements that need them will be Not verified.`)
  if (skipped) notes.push(`${skipped} record${skipped === 1 ? '' : 's'} without a valid time ${skipped === 1 ? 'was' : 'were'} ignored.`)
  return { label: name, origin: 'upload', samples, events, notes }
}

export function toCsv(log: RecordedLog) {
  const cell = (v: unknown) => (v == null ? '' : typeof v === 'number' ? String(+v.toFixed(7)) : String(v))
  return [EXPORT_FIELDS.join(','), ...log.samples.map((s) => EXPORT_FIELDS.map((f) => cell(s[f])).join(','))].join('\n')
}

export function toJson(log: RecordedLog, missionId: string) {
  return JSON.stringify({
    format: 'vegapilot-demo-log/1', simulated: log.origin === 'simulation', missionId, notes: log.notes,
    samples: log.samples.map((s) => Object.fromEntries(EXPORT_FIELDS.map((f) => [f, s[f]]))),
  })
}
