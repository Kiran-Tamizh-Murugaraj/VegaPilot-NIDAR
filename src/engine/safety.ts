import { MODE_LABEL } from '@/lib/format'
import type { RecordedLog, SafetyConditionId, SafetyOccurrence } from '@/types'

/** Seconds allowed between a requested response and the mode record that proves it. */
export const RESPONSE_LIMIT = 5

export type SafetyCheck = 'awaiting' | 'verified' | 'not_observed' | 'not_verified'

export const SAFETY_CONDITIONS: { id: SafetyConditionId; name: string; criterion: string; response: string }[] = [
  { id: 'battery', name: 'Low battery', criterion: 'Charge below 25%', response: 'Warn, then return to launch' },
  { id: 'link', name: 'Loss of command link', criterion: 'No link for 2.5 s', response: 'Return to launch' },
  { id: 'gnss', name: 'GNSS issue', criterion: 'Graded by navigation confidence', response: 'Alert at DEGRADED, altitude hold at LOW, land at LOST' },
  { id: 'unstable', name: 'Unstable flight', criterion: 'Roll or pitch above 30°', response: 'Level and hold altitude' },
  { id: 'abort', name: 'Mission abort', criterion: 'Operator command', response: 'Hold position, then return to launch' },
  { id: 'rtl', name: 'Return to launch', criterion: 'Operator command or planned end', response: 'Return to launch and land' },
  { id: 'emergency', name: 'Emergency landing', criterion: 'Return not possible', response: 'Controlled descent in place' },
]

/** Looks for the requested mode in the recorded log. A request alone proves nothing. */
export function observe(o: SafetyOccurrence, log: RecordedLog): { check: SafetyCheck; at: number | null; text: string } {
  if (o.requestedAt == null || o.requestedMode == null) {
    return { check: 'not_verified', at: null, text: 'Alert only. No aircraft response was requested.' }
  }
  const win = log.samples.filter((s) => s.t >= o.requestedAt! && s.t <= o.requestedAt! + RESPONSE_LIMIT)
  const hit = win.find((s) => s.mode === o.requestedMode)
  if (hit) return { check: 'verified', at: hit.t, text: `${MODE_LABEL[o.requestedMode]} recorded ${(hit.t - o.requestedAt).toFixed(1)} s after the request.` }
  if (!win.length || win.some((s) => s.mode == null)) return { check: 'not_verified', at: null, text: 'Mode records are missing for the response window.' }
  return { check: 'not_observed', at: null, text: `The log shows ${MODE_LABEL[win[win.length - 1].mode!]}, not ${MODE_LABEL[o.requestedMode]}, within ${RESPONSE_LIMIT} s.` }
}
