import { SAFETY_CONDITIONS, observe } from '@/engine/safety'
import { SCENARIOS } from '@/data/scenarios'
import { outcome, tally } from '@/engine/verify'
import { distance } from '@/lib/geo'
import { clock, duration, metres } from '@/lib/format'
import type { Confidence, Flight, Mission, RecordedLog, Result, ScenarioId } from '@/types'

export interface ReportData {
  number: string
  created: Date
  mission: Mission
  log: RecordedLog
  scenario: string
  results: Result[]
  counts: ReturnType<typeof tally>
  verdict: ReturnType<typeof outcome>
  summary: string
  metrics: [string, string][]
  navigation: { t: number; from: Confidence; to: Confidence; note: string }[]
  safety: { name: string; trigger: string; detected: string; requested: string; observed: string; check: string }[]
  limitations: string[]
  digest: string
}

const range = (v: (number | null)[]) => {
  const n = v.filter((x): x is number => x != null)
  return n.length ? { min: Math.min(...n), max: Math.max(...n), last: n[n.length - 1] } : null
}

async function sha256(text: string) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
  } catch { return 'Unavailable: needs a secure (https or localhost) page' }
}

/** Collects everything a report states. Every value is derived from the recorded log. */
export async function buildReport(p: { mission: Mission; log: RecordedLog; results: Result[]; scenario: ScenarioId; flight: Flight }): Promise<ReportData> {
  const { mission, log, results } = p
  const sim = log.origin === 'simulation'
  const counts = tally(results)
  const verdict = outcome(results)
  const s = log.samples
  const created = new Date()
  const alt = range(s.map((x) => x.alt)), spd = range(s.map((x) => x.speed)), bat = range(s.map((x) => x.battery)), unc = range(s.map((x) => x.hacc))
  let dist = 0, gapPos = 0
  for (let k = 1; k < s.length; k++) {
    const a = s[k - 1], b = s[k]
    if (a.lat != null && a.lon != null && b.lat != null && b.lon != null) dist += distance({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon })
    else gapPos++
  }
  const navigation: ReportData['navigation'] = []
  let prev: Confidence | null = null
  for (const x of s) {
    if (x.confidence && prev && x.confidence !== prev) navigation.push({ t: x.t, from: prev, to: x.confidence, note: `Uncertainty ${x.hacc?.toFixed(1)} m${x.sats != null ? `, ${x.sats} satellites` : ''}` })
    if (x.confidence) prev = x.confidence
  }
  const CHECK = { verified: 'Verified in log', not_observed: 'Response not observed', not_verified: 'Not verified', awaiting: 'Awaiting log' }
  const safety = !sim ? [] : p.flight.safety.map((o) => {
    const seen = observe(o, log)
    return {
      name: SAFETY_CONDITIONS.find((c) => c.id === o.condition)!.name, trigger: o.trigger, detected: clock(o.detectedAt),
      requested: o.requestedAction ? `${o.requestedAction} (${clock(o.requestedAt)})` : 'Alert only', observed: seen.at != null ? clock(seen.at) : 'No', check: CHECK[seen.check],
    }
  })
  const unconfirmed = results.filter((r) => !r.req.confirmed).length
  const pending = results.filter((r) => r.verdict === 'NOT_VERIFIED')
  const say = (n: number) => `${n} of ${counts.total}`
  return {
    number: `VPR-${mission.id}-${created.toISOString().slice(0, 16).replace(/\D/g, '')}`,
    created, mission, log, results, counts, verdict, navigation, safety,
    scenario: sim ? SCENARIOS[p.scenario].name : 'Uploaded log',
    summary: `${log.label} for ${mission.name} was checked against ${counts.total} mission requirement${counts.total === 1 ? '' : 's'}. ${say(counts.passed)} passed, ${say(counts.failed)} failed and ${say(counts.unverified)} could not be verified. ${
      verdict.verdict === 'PASSED' ? 'Every requirement is supported by recorded evidence.'
        : verdict.verdict === 'FAILED' ? 'The contract is not satisfied because recorded evidence contradicts at least one requirement.'
          : 'The contract is not fully verified. Requirements without sufficient evidence are not counted as passes.'}`,
    metrics: [
      ['Log duration', duration(s.at(-1)?.t ?? 0)], ['Records', String(s.length)],
      ['Distance', gapPos > 1 ? `At least ${metres(dist)}` : metres(dist)], ['Highest altitude', alt ? `${alt.max.toFixed(1)} m` : 'Not recorded'],
      ['Highest speed', spd ? `${spd.max.toFixed(1)} m/s` : 'Not recorded'], ['Battery at last record', bat ? `${bat.last.toFixed(0)}%` : 'Not recorded'],
      ['Largest uncertainty', unc ? `${unc.max.toFixed(1)} m` : 'Not recorded'], ['Planned waypoints', String(mission.waypoints.length)],
    ],
    limitations: [
      ...(sim ? ['All data in this report comes from a software simulation. It is not evidence of real flight performance and must not be submitted as such.'] : ['The uploaded log was checked as supplied. VEGAPilot has not confirmed where it came from.']),
      ...pending.map((r) => `${r.req.id} ${r.req.name}: not verified. ${r.reason}`),
      ...log.notes,
      ...(unconfirmed ? [`${unconfirmed} requirement${unconfirmed === 1 ? ' uses' : 's use'} illustrative tolerances that have not been checked against the official rulebook.`] : []),
      'Navigation-confidence thresholds are illustrative and have not been validated in flight.',
      'Compatibility of ARIES v3 / VEGA with ArduPilot, PX4 or MAVLink has not been established.',
      'Verification runs on the ground after flight. It does not replace or modify the onboard autopilot.',
    ],
    digest: await sha256(JSON.stringify(s)),
  }
}
