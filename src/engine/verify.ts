import { rank } from './confidence'
import { MAX_GAP, streamOf } from './log'
import { distance } from '@/lib/geo'
import { MODE_LABEL, STREAM_CODE, clock } from '@/lib/format'
import type { EvidenceRef, FlightMode, LogSample, Mission, RecordedLog, Requirement, RequirementType, Result, StreamId, Verdict } from '@/types'

/**
 * Mission Contract verification.
 *
 * Pure functions over a recorded log. Three-valued by design:
 *   PASSED        trusted records show the criterion was met
 *   FAILED        trusted, complete records show it was not met
 *   NOT_VERIFIED  anything else (missing fields, gaps, untrusted position, never exercised)
 * No code path turns absent evidence into PASSED.
 */
export const REQUIREMENT_TYPES: Record<RequirementType, {
  label: string; method: string; streams: StreamId[]
  uses: ('waypoint' | 'tolerance' | 'duration' | 'mode' | 'level')[]
  toleranceLabel?: string; toleranceUnit?: string; durationLabel?: string
}> = {
  position_hold: {
    label: 'Position hold', method: 'Check position error and duration', streams: ['position', 'navHealth'],
    uses: ['waypoint', 'tolerance', 'duration'], toleranceLabel: 'Position tolerance', toleranceUnit: 'm', durationLabel: 'Hold time',
  },
  altitude_hold: {
    label: 'Altitude hold', method: 'Check altitude error and duration', streams: ['altitude'],
    uses: ['waypoint', 'tolerance', 'duration'], toleranceLabel: 'Altitude tolerance', toleranceUnit: 'm', durationLabel: 'Hold time',
  },
  waypoint_reached: {
    label: 'Waypoint reached', method: 'Compare recorded position with waypoint tolerance', streams: ['position', 'navHealth'],
    uses: ['waypoint', 'tolerance', 'duration'], toleranceLabel: 'Acceptance radius', toleranceUnit: 'm', durationLabel: 'Dwell time',
  },
  mode_entered: { label: 'Flight mode entered', method: 'Check mode-change records', streams: ['mode'], uses: ['mode'] },
  nav_confidence: {
    label: 'Navigation confidence', method: 'Check the graded confidence in every record', streams: ['navHealth'], uses: ['level'],
  },
  safe_response: {
    label: 'Safe response observed', method: 'Match confidence events with mode-change records', streams: ['navHealth', 'mode'],
    uses: ['duration'], durationLabel: 'Response limit',
  },
  battery_reserve: {
    label: 'Battery reserve', method: 'Read battery at the end of the flight', streams: ['battery'], uses: ['tolerance'],
    toleranceLabel: 'Minimum reserve', toleranceUnit: '%',
  },
  landing_accuracy: {
    label: 'Landing accuracy', method: 'Compare final position with the launch point', streams: ['position', 'altitude', 'navHealth'],
    uses: ['tolerance'], toleranceLabel: 'Landing radius', toleranceUnit: 'm',
  },
}

export const SAFE_MODES: FlightMode[] = ['ALT_HOLD', 'LAND', 'RTL']

export function expectedText(r: Requirement): string {
  const wp = r.waypoint === 0 ? 'every planned waypoint' : `WP${r.waypoint}`
  switch (r.type) {
    case 'position_hold': return `Within ±${r.tolerance} m of ${wp} for ${r.duration} s`
    case 'altitude_hold': return `Within ±${r.tolerance} m of the ${wp} altitude for ${r.duration} s`
    case 'waypoint_reached': return `Within ${r.tolerance} m of ${wp} for ${r.duration} s`
    case 'mode_entered': return `${MODE_LABEL[r.mode]} recorded`
    case 'nav_confidence': return `${r.level} or better while armed`
    case 'safe_response': return `Safe mode recorded within ${r.duration} s of LOW or LOST`
    case 'battery_reserve': return `At least ${r.tolerance}% at landing`
    case 'landing_accuracy': return `Landed within ${r.tolerance} m of launch`
  }
}

export function toleranceText(r: Requirement): string {
  switch (r.type) {
    case 'position_hold': return `±${r.tolerance} m, ${r.duration} s`
    case 'altitude_hold': return `±${r.tolerance} m, ${r.duration} s`
    case 'waypoint_reached': return `${r.tolerance} m, ${r.duration} s`
    case 'mode_entered': return 'None'
    case 'nav_confidence': return `${r.level} minimum`
    case 'safe_response': return `${r.duration} s`
    case 'battery_reserve': return `${r.tolerance}% minimum`
    case 'landing_accuracy': return `${r.tolerance} m`
  }
}

/** Flags contract terms the current mission plan cannot satisfy or test. */
export function precheck(r: Requirement, m: Mission): string | null {
  const meta = REQUIREMENT_TYPES[r.type]
  if (!meta.uses.includes('waypoint')) return null
  if (!m.waypoints.length) return 'The mission has no waypoints.'
  if (r.waypoint > m.waypoints.length) return `The mission has no WP${r.waypoint}.`
  const targets = r.waypoint === 0 ? m.waypoints : [m.waypoints[r.waypoint - 1]]
  const short = targets.find((w) => w.hold < r.duration)
  return short ? `WP${m.waypoints.indexOf(short) + 1} is held for ${short.hold} s, but ${r.duration} s is required.` : null
}

type Partial_ = Pick<Result, 'verdict' | 'actual' | 'reason' | 'at' | 'evidence'> & { series?: Result['series'] }

const untrusted = (s: LogSample) => s.confidence === 'LOW' || s.confidence === 'LOST'

function ref(stream: StreamId, a: LogSample, b: LogSample, kind: EvidenceRef['kind'], note: string): EvidenceRef {
  return { stream, from: a.t, to: b.t, iFrom: a.i, iTo: b.i, kind, note }
}

/** Contiguous runs of samples meeting a condition, broken by any gap in time. */
function runs(samples: LogSample[], test: (s: LogSample) => boolean) {
  const out: { a: LogSample; b: LogSample }[] = []
  let prev: LogSample | null = null
  let open: { a: LogSample; b: LogSample } | null = null
  for (const s of samples) {
    const joined = prev != null && s.t - prev.t <= MAX_GAP
    if (test(s)) {
      if (open && joined) open.b = s
      else { open = { a: s, b: s }; out.push(open) }
    } else open = null
    prev = s
  }
  return out
}
const len = (r: { a: LogSample; b: LogSample }) => r.b.t - r.a.t
const longest = (rs: { a: LogSample; b: LogSample }[]) => rs.reduce<{ a: LogSample; b: LogSample } | null>((m, r) => (!m || len(r) > len(m) ? r : m), null)

/** Missing stretches: null fields plus silences between records. */
function holes(samples: LogSample[], bad: (s: LogSample) => boolean) {
  const out = runs(samples, bad)
  for (let k = 1; k < samples.length; k++) {
    if (samples[k].t - samples[k - 1].t > MAX_GAP) out.push({ a: samples[k - 1], b: samples[k] })
  }
  return out.sort((p, q) => p.a.t - q.a.t)
}

const nv = (reason: string, evidence: EvidenceRef[] = [], actual = 'Insufficient evidence', at: number | null = null, series?: Result['series']): Partial_ =>
  ({ verdict: 'NOT_VERIFIED', actual, reason, at, evidence, series })

function slice(log: LogSample[], from: number, to: number) {
  return log.filter((s) => s.t >= from && s.t <= to)
}

/** Shared by position hold and waypoint checks: longest trusted dwell inside a radius. */
function dwell(log: LogSample[], centre: { lat: number; lon: number }, radius: number) {
  const err = (s: LogSample) => (s.lat == null || s.lon == null ? null : distance(centre, { lat: s.lat, lon: s.lon }))
  const inside = (s: LogSample) => { const e = err(s); return e != null && s.confidence != null && !untrusted(s) && e <= radius }
  const near = log.filter((s) => { const e = err(s); return e != null && e <= Math.max(radius * 4, 10) })
  return { err, best: longest(runs(log, inside)), near }
}

function checkPositionHold(r: Requirement, log: LogSample[], m: Mission): Partial_ {
  const w = m.waypoints[r.waypoint - 1]
  if (!w) return nv(`The mission plan has no WP${r.waypoint}, so there is nothing to compare the log with.`)
  if (log.every((s) => s.lat == null || s.lon == null)) return nv('The log contains no position records.', [ref('position', log[0], log[log.length - 1], 'missing', 'No position records')])
  if (log.every((s) => s.confidence == null)) return nv('Navigation health was not recorded, so the quality of the position records is unknown.', [ref('navHealth', log[0], log[log.length - 1], 'missing', 'No navigation-health records')])
  const { err, best, near } = dwell(log, w, r.tolerance)
  const bad = (s: LogSample) => s.lat == null || s.lon == null || s.confidence == null || untrusted(s)
  if (!near.length) {
    const gaps = holes(log, bad)
    if (gaps.length) return nv(`No record places the aircraft near WP${r.waypoint}, and the log has gaps where it could have been there.`, gaps.slice(0, 3).map((g) => ref('position', g.a, g.b, 'missing', 'Position missing or untrusted')))
    return { verdict: 'FAILED', actual: `Never near WP${r.waypoint}`, reason: 'The position record is complete and never approaches the waypoint.', at: log[log.length - 1].t, evidence: [ref('position', log[0], log[log.length - 1], 'contradicts', 'Complete position record')] }
  }
  const win = slice(log, near[0].t - 1, near[near.length - 1].t + 1)
  const series: Result['series'] = { label: `Distance from WP${r.waypoint}`, unit: 'm', limit: r.tolerance, limitKind: 'max', points: win.map((s) => ({ t: s.t, v: err(s) })) }
  const got = best ? len(best) : 0
  if (best && got >= r.duration) {
    const peak = Math.max(...slice(log, best.a.t, best.b.t).map((s) => err(s) ?? 0))
    return {
      verdict: 'PASSED', actual: `${got.toFixed(0)} s within tolerance, peak error ${peak.toFixed(1)} m`,
      reason: `An unbroken ${got.toFixed(0)} s run of trusted position records stays within ±${r.tolerance} m.`, at: best.a.t, series,
      evidence: [ref('position', best.a, best.b, 'supports', `${got.toFixed(0)} s inside ±${r.tolerance} m`), ref('navHealth', best.a, best.b, 'supports', 'Confidence HIGH or DEGRADED throughout')],
    }
  }
  const gaps = holes(win, (s) => s.lat == null || s.lon == null)
  const weak = runs(win, (s) => untrusted(s) || (s.lat != null && s.confidence == null))
  if (gaps.length || weak.length) {
    const why = [
      ...gaps.slice(0, 1).map((g) => `position records are missing from ${clock(g.a.t)} to ${clock(g.b.t)}`),
      ...weak.slice(0, 1).map((g) => `position was untrusted from ${clock(g.a.t)} to ${clock(g.b.t)} because navigation confidence was ${g.a.confidence ?? 'not recorded'}`),
    ].join(', and ')
    return nv(`${why[0].toUpperCase()}${why.slice(1)}. The longest usable run is ${got.toFixed(0)} s of the ${r.duration} s required.`, [
      ...gaps.map((g) => ref('position', g.a, g.b, 'missing', 'Position not recorded')),
      ...weak.map((g) => ref('navHealth', g.a, g.b, 'missing', `Confidence ${g.a.confidence ?? 'not recorded'}`)),
      ...(best ? [ref('position', best.a, best.b, 'supports', `Usable, but only ${got.toFixed(0)} s`)] : []),
    ], `${got.toFixed(0)} s of usable evidence`, (gaps[0] ?? weak[0]).a.t, series)
  }
  const worst = win.reduce((p, s) => ((err(s) ?? 0) > (err(p) ?? 0) && s.t > (best?.a.t ?? 0) ? s : p), best?.a ?? win[0])
  return {
    verdict: 'FAILED', actual: `Longest run ${got.toFixed(0)} s, needed ${r.duration} s`, at: best ? best.b.t : worst.t, series,
    reason: `Position records are complete and trusted here, and the aircraft left the ±${r.tolerance} m limit before ${r.duration} s had passed.`,
    evidence: [ref('position', win[0], win[win.length - 1], 'contradicts', `Longest run inside ±${r.tolerance} m: ${got.toFixed(0)} s`)],
  }
}

function checkAltitudeHold(r: Requirement, log: LogSample[], m: Mission): Partial_ {
  const w = m.waypoints[r.waypoint - 1]
  if (!w) return nv(`The mission plan has no WP${r.waypoint}, so there is nothing to compare the log with.`)
  if (log.every((s) => s.alt == null)) return nv('The log contains no altitude records.', [ref('altitude', log[0], log[log.length - 1], 'missing', 'No altitude records')])
  const err = (s: LogSample) => (s.alt == null ? null : Math.abs(s.alt - w.alt))
  const best = longest(runs(log, (s) => { const e = err(s); return e != null && e <= r.tolerance }))
  const got = best ? len(best) : 0
  const centre = best ? (best.a.t + best.b.t) / 2 : log[log.length - 1].t / 2
  const view = slice(log, Math.min(best?.a.t ?? centre, centre - 25) - 8, Math.max(best?.b.t ?? centre, centre + 25) + 8)
  const series: Result['series'] = { label: `Altitude error at ${w.alt} m`, unit: 'm', limit: r.tolerance, limitKind: 'max', points: view.map((s) => ({ t: s.t, v: err(s) })) }
  if (best && got >= r.duration) {
    const peak = Math.max(...slice(log, best.a.t, best.b.t).map((s) => err(s) ?? 0))
    return { verdict: 'PASSED', actual: `${got.toFixed(0)} s within tolerance, peak error ${peak.toFixed(1)} m`, reason: `An unbroken ${got.toFixed(0)} s run stays within ±${r.tolerance} m of ${w.alt} m.`, at: best.a.t, series, evidence: [ref('altitude', best.a, best.b, 'supports', `${got.toFixed(0)} s inside ±${r.tolerance} m`)] }
  }
  const gaps = holes(log, (s) => s.alt == null)
  if (gaps.length) return nv(`Altitude records are missing from ${clock(gaps[0].a.t)} to ${clock(gaps[0].b.t)}.`, gaps.map((g) => ref('altitude', g.a, g.b, 'missing', 'Altitude not recorded')), `${got.toFixed(0)} s of usable evidence`, gaps[0].a.t, series)
  return { verdict: 'FAILED', actual: `Longest run ${got.toFixed(0)} s, needed ${r.duration} s`, reason: `Altitude records are complete and never stay within ±${r.tolerance} m of ${w.alt} m for long enough.`, at: best?.b.t ?? 0, series, evidence: [ref('altitude', log[0], log[log.length - 1], 'contradicts', 'Complete altitude record')] }
}

function checkWaypoints(r: Requirement, log: LogSample[], m: Mission): Partial_ {
  const list = r.waypoint === 0 ? m.waypoints.map((w, i) => ({ w, n: i + 1 })) : [{ w: m.waypoints[r.waypoint - 1], n: r.waypoint }]
  if (!list.length || !list[0].w) return nv(r.waypoint ? `The mission plan has no WP${r.waypoint}.` : 'The mission plan has no waypoints.')
  if (log.every((s) => s.confidence == null)) return nv('Navigation health was not recorded, so the quality of the position records is unknown.', [ref('navHealth', log[0], log[log.length - 1], 'missing', 'No navigation-health records')])
  const reached: number[] = [], failed: number[] = [], unknown: number[] = []
  const good: EvidenceRef[] = [], gap: EvidenceRef[] = [], bad: EvidenceRef[] = []
  let at: number | null = null
  let cursor = 0
  for (const { w, n } of list) {
    const after = log.filter((s) => s.t >= cursor)
    const { best } = dwell(after, w, r.tolerance)
    if (best && len(best) >= r.duration) {
      reached.push(n)
      at = best.a.t
      good.push(ref('position', best.a, best.b, 'supports', `WP${n}: ${len(best).toFixed(0)} s inside ${r.tolerance} m`))
      cursor = best.b.t
      continue
    }
    const gaps = holes(after, (s) => s.lat == null || s.lon == null || s.confidence == null || untrusted(s))
    if (gaps.length || !after.length) {
      unknown.push(n)
      gap.push(...gaps.slice(0, 2).map((g) => ref('position', g.a, g.b, 'missing', `WP${n}: position missing or untrusted`)))
    } else {
      failed.push(n)
      bad.push(ref('position', after[0], after[after.length - 1], 'contradicts', `WP${n}: ${best ? `only ${len(best).toFixed(0)} s inside ${r.tolerance} m` : 'never reached'}`))
    }
  }
  const actual = `${reached.length} of ${list.length} reached`
  const names = (a: number[]) => a.map((n) => `WP${n}`).join(', ')
  if (failed.length) return { verdict: 'FAILED', actual, reason: `Trusted, complete position records show ${names(failed)} was not reached and held for ${r.duration} s.`, at: bad[0].from, evidence: [...bad, ...gap, ...good] }
  if (unknown.length) return nv(`Position evidence for ${names(unknown)} is missing or untrusted.`, [...gap, ...good], actual, gap[0]?.from ?? null)
  return { verdict: 'PASSED', actual, reason: `Trusted position records show ${list.length === 1 ? 'the waypoint' : 'each waypoint'} reached${list.length === 1 ? '' : ' in order'} and held for at least ${r.duration} s.`, at, evidence: good }
}

function checkMode(r: Requirement, log: LogSample[]): Partial_ {
  const hit = runs(log, (s) => s.mode === r.mode)
  if (hit.length) {
    return { verdict: 'PASSED', actual: `Entered at ${clock(hit[0].a.t)}`, reason: `The log records ${MODE_LABEL[r.mode]} from ${clock(hit[0].a.t)} to ${clock(hit[0].b.t)}.`, at: hit[0].a.t, evidence: hit.map((h) => ref('mode', h.a, h.b, 'supports', `Mode ${r.mode}`)) }
  }
  const gaps = holes(log, (s) => s.mode == null)
  if (gaps.length) {
    const all = log.every((s) => s.mode == null)
    return nv(all ? 'Flight-mode records are absent from the log. The mode may have been entered, but nothing recorded proves it.' : 'Flight-mode records have gaps, so the mode could have been entered unrecorded.', gaps.map((g) => ref('mode', g.a, g.b, 'missing', 'Mode not recorded')), 'No mode records', all ? null : gaps[0].a.t)
  }
  return { verdict: 'FAILED', actual: 'Mode never entered', reason: `Mode records are complete and do not contain ${MODE_LABEL[r.mode]}.`, at: log[log.length - 1].t, evidence: [ref('mode', log[0], log[log.length - 1], 'contradicts', 'Complete mode record')] }
}

function checkConfidence(r: Requirement, log: LogSample[]): Partial_ {
  const armedKnown = log.some((s) => s.armed != null)
  const f = armedKnown ? log.filter((s) => s.armed !== false) : log
  const below = runs(f, (s) => s.confidence != null && rank(s.confidence) < rank(r.level))
  const total = below.reduce((a, b) => a + len(b), 0)
  const series: Result['series'] | undefined = f.some((s) => s.hacc != null)
    ? { label: 'Position uncertainty', unit: 'm', limit: { HIGH: 1.5, DEGRADED: 3.5, LOW: 8, LOST: 99 }[r.level], limitKind: 'max', points: f.filter((_, k) => k % 2 === 0).map((s) => ({ t: s.t, v: s.hacc })) } : undefined
  if (below.length) {
    const worst = f.reduce<LogSample['confidence']>((w, s) => (s.confidence && (!w || rank(s.confidence) < rank(w)) ? s.confidence : w), null)
    return { verdict: 'FAILED', actual: `Fell to ${worst} for ${total.toFixed(0)} s`, reason: `Navigation-health records show confidence below ${r.level} from ${clock(below[0].a.t)} to ${clock(below[0].b.t)}.`, at: below[0].a.t, series, evidence: below.map((b) => ref('navHealth', b.a, b.b, 'contradicts', `Confidence ${b.a.confidence}`)) }
  }
  const gaps = holes(f, (s) => s.confidence == null)
  if (gaps.length || !f.length) return nv('Navigation-health records are missing for part or all of the flight, so a drop could have gone unrecorded.', gaps.map((g) => ref('navHealth', g.a, g.b, 'missing', 'Navigation health not recorded')), 'Insufficient evidence', gaps[0]?.a.t ?? null, series)
  const low = f.reduce((p, s) => (rank(s.confidence!) < rank(p.confidence!) ? s : p), f[0])
  return { verdict: 'PASSED', actual: `Lowest level ${low.confidence}`, reason: `Every navigation-health record while armed is ${r.level} or better.`, at: low.t, series, evidence: [ref('navHealth', f[0], f[f.length - 1], 'supports', `${f.length} records at ${r.level} or better`)] }
}

function checkResponse(r: Requirement, log: LogSample[]): Partial_ {
  const isLow = (s: LogSample) => untrusted(s)
  const lows = runs(log.filter((s) => s.armed !== false), isLow)
  if (!lows.length) {
    const gaps = holes(log, (s) => s.confidence == null)
    return gaps.length
      ? nv('Navigation-health records are missing, so it is unknown whether a response was ever needed.', gaps.map((g) => ref('navHealth', g.a, g.b, 'missing', 'Navigation health not recorded')))
      : nv('Confidence never fell to LOW in this flight, so the response was never exercised. An untested response is not a pass.', [ref('navHealth', log[0], log[log.length - 1], 'missing', 'No LOW or LOST event')], 'Not exercised')
  }
  const evidence: EvidenceRef[] = []
  let worst: Verdict = 'PASSED', actual = '', reason = '', at = lows[0].a.t
  for (const l of lows) {
    const win = slice(log, l.a.t, l.a.t + r.duration)
    const hit = win.find((s) => s.mode && SAFE_MODES.includes(s.mode))
    evidence.push(ref('navHealth', l.a, l.b, 'supports', `Detected: confidence ${l.a.confidence}`))
    if (hit) {
      evidence.push(ref('mode', hit, hit, 'supports', `Observed: ${hit.mode} after ${(hit.t - l.a.t).toFixed(1)} s`))
      if (worst === 'PASSED') { actual = `${MODE_LABEL[hit.mode!]} after ${(hit.t - l.a.t).toFixed(1)} s`; reason = `The log shows the aircraft in ${MODE_LABEL[hit.mode!]} ${(hit.t - l.a.t).toFixed(1)} s after confidence fell to ${l.a.confidence}.`; at = hit.t }
      continue
    }
    const ended = win[win.length - 1].t < l.a.t + r.duration - MAX_GAP
    if (ended || holes(win, (s) => s.mode == null).length) {
      evidence.push(ref('mode', win[0], win[win.length - 1], 'missing', 'Mode not recorded in the response window'))
      if (worst !== 'FAILED') { worst = 'NOT_VERIFIED'; actual = 'No mode records'; reason = 'A response was requested, but mode records for the response window are missing. The request alone does not prove a response.'; at = l.a.t }
      continue
    }
    worst = 'FAILED'
    const late = log.find((s) => s.t > l.a.t && s.t <= l.b.t && s.mode && SAFE_MODES.includes(s.mode))
    evidence.push(ref('mode', win[0], win[win.length - 1], 'contradicts', `Stayed in ${win[0].mode}`))
    actual = late ? `${MODE_LABEL[late.mode!]} after ${(late.t - l.a.t).toFixed(1)} s` : 'No safe mode recorded'
    reason = late
      ? `The response came after the ${r.duration} s limit.`
      : `Mode records are complete and show the aircraft stayed in ${MODE_LABEL[win[0].mode!]}. The warning was raised, but the response did not happen.`
    at = l.a.t
  }
  return { verdict: worst, actual, reason, at, evidence }
}

function checkBattery(r: Requirement, log: LogSample[]): Partial_ {
  const end = log[log.length - 1]
  const known = log.filter((s) => s.battery != null)
  const last = known[known.length - 1]
  const series: Result['series'] | undefined = last ? { label: 'Battery', unit: '%', limit: r.tolerance, limitKind: 'min', points: log.filter((_, k) => k % 4 === 0).map((s) => ({ t: s.t, v: s.battery })) } : undefined
  if (!last) return nv('The log contains no battery records.', [ref('battery', log[0], end, 'missing', 'No battery records')])
  if (last.battery! < r.tolerance) return { verdict: 'FAILED', actual: `${last.battery!.toFixed(0)}% at ${clock(last.t)}`, reason: `The last battery record is below the ${r.tolerance}% reserve.`, at: last.t, series, evidence: [ref('battery', last, last, 'contradicts', `${last.battery!.toFixed(1)}%`)] }
  if (end.t - last.t > MAX_GAP) return nv(`Battery records stop at ${clock(last.t)}, ${Math.round(end.t - last.t)} s before the log ends. The charge at landing is unknown.`, [ref('battery', last, end, 'missing', 'Battery not recorded'), ref('battery', last, last, 'supports', `Last record ${last.battery!.toFixed(0)}%`)], `${last.battery!.toFixed(0)}% at last record`, last.t, series)
  if (end.armed !== false) return nv('The log does not show the aircraft disarmed, so the reading may not be the value at landing.', [ref('battery', last, last, 'missing', 'Landing not confirmed')], `${last.battery!.toFixed(0)}% at last record`, last.t, series)
  return { verdict: 'PASSED', actual: `${last.battery!.toFixed(0)}% at landing`, reason: `The final battery record is above the ${r.tolerance}% reserve.`, at: last.t, series, evidence: [ref('battery', last, last, 'supports', `${last.battery!.toFixed(1)}%`)] }
}

function checkLanding(r: Requirement, log: LogSample[], m: Mission): Partial_ {
  const end = log[log.length - 1]
  const tail = slice(log, end.t - 2, end.t)
  const ok = tail.filter((s) => s.lat != null && s.lon != null && s.alt != null && s.confidence != null && !untrusted(s))
  if (ok.length < tail.length || !ok.length) return nv('Position, altitude or navigation-health records are missing or untrusted at the end of the log.', [ref('position', tail[0], end, 'missing', 'Landing not fully recorded')])
  if (end.alt! > 1) return nv('The log ends before the aircraft is on the ground.', [ref('altitude', end, end, 'missing', `Altitude ${end.alt!.toFixed(1)} m at the last record`)], 'Landing not recorded', end.t)
  const d = distance(m.launch, { lat: end.lat!, lon: end.lon! })
  const pass = d <= r.tolerance
  return { verdict: pass ? 'PASSED' : 'FAILED', actual: `${d.toFixed(1)} m from launch`, reason: pass ? `The final trusted position is within ${r.tolerance} m of the launch point.` : `The final trusted position is outside the ${r.tolerance} m landing radius.`, at: end.t, evidence: [ref('position', tail[0], end, pass ? 'supports' : 'contradicts', `${d.toFixed(1)} m from launch`), ref('altitude', tail[0], end, 'supports', 'On the ground')] }
}

export function evaluate(req: Requirement, log: RecordedLog, mission: Mission): Result {
  const s = log.samples
  const meta = REQUIREMENT_TYPES[req.type]
  let p: Partial_
  if (!s.length) p = nv('The log is empty.')
  else switch (req.type) {
    case 'position_hold': p = checkPositionHold(req, s, mission); break
    case 'altitude_hold': p = checkAltitudeHold(req, s, mission); break
    case 'waypoint_reached': p = checkWaypoints(req, s, mission); break
    case 'mode_entered': p = checkMode(req, s); break
    case 'nav_confidence': p = checkConfidence(req, s); break
    case 'safe_response': p = checkResponse(req, s); break
    case 'battery_reserve': p = checkBattery(req, s); break
    case 'landing_accuracy': p = checkLanding(req, s, mission); break
  }
  return {
    req, ...p, expected: expectedText(req), toleranceText: toleranceText(req), method: meta.method,
    source: meta.streams.map((x) => `${streamOf(x).label} (${STREAM_CODE[x]})`).join(', '),
  }
}

export const evaluateAll = (reqs: Requirement[], log: RecordedLog, mission: Mission) => reqs.map((r) => evaluate(r, log, mission))

export function tally(results: Result[]) {
  return {
    passed: results.filter((r) => r.verdict === 'PASSED').length,
    failed: results.filter((r) => r.verdict === 'FAILED').length,
    unverified: results.filter((r) => r.verdict === 'NOT_VERIFIED').length,
    total: results.length,
  }
}

/** Contract outcome: satisfied only if every requirement has evidence of passing. */
export function outcome(results: Result[]): { verdict: Verdict; text: string } {
  const n = tally(results)
  if (n.failed) return { verdict: 'FAILED', text: 'Contract not satisfied' }
  if (n.unverified || !n.total) return { verdict: 'NOT_VERIFIED', text: 'Contract not fully verified' }
  return { verdict: 'PASSED', text: 'Contract satisfied' }
}
