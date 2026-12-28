import type { Confidence, FlightMode } from '@/types'

/**
 * Navigation-confidence grading.
 *
 * Runs on the ground from telemetry. It grades the *estimate* (horizontal position
 * uncertainty), not the GNSS receiver: losing GNSS degrades confidence as the
 * estimator coasts, but does not by itself mean that navigation is lost.
 * Thresholds are illustrative and must be replaced with tested criteria.
 */
export const CONFIDENCE_CRITERIA = {
  HIGH: { maxHacc: 1.5, text: 'Position uncertainty up to 1.5 m with a GNSS fix' },
  DEGRADED: { maxHacc: 3.5, text: 'Position uncertainty up to 3.5 m, with or without a GNSS fix' },
  LOW: { maxHacc: 8, text: 'Position uncertainty up to 8 m' },
  LOST: { maxHacc: Infinity, text: 'Position uncertainty above 8 m, or no position estimate' },
} as const

export const LEVELS: Confidence[] = ['HIGH', 'DEGRADED', 'LOW', 'LOST']
export const rank = (c: Confidence) => 3 - LEVELS.indexOf(c)

export const LEVEL_INFO: Record<Confidence, { meaning: string; response: string; brief: string }> = {
  HIGH: {
    meaning: 'Navigation estimates satisfy defined health criteria.',
    response: 'Continue under normal conditions.', brief: 'Continue as planned',
  },
  DEGRADED: {
    meaning: 'Navigation quality is deteriorating.',
    response: 'Alert the operator and reassess mission progression.', brief: 'Alert operator, reassess',
  },
  LOW: {
    meaning: 'Navigation estimates are unreliable.',
    response: 'Autopilot applies a validated safe response.', brief: 'Autopilot safe response',
  },
  LOST: {
    meaning: 'Navigation estimates cannot be trusted.',
    response: 'Autopilot enters an appropriate validated failsafe.', brief: 'Autopilot failsafe',
  },
}

/** Response the (simulated) autopilot is expected to make at each level. */
export const LEVEL_RESPONSE_MODE: Record<Confidence, FlightMode | null> = {
  HIGH: null, DEGRADED: null, LOW: 'ALT_HOLD', LOST: 'LAND',
}

export function gradeInstant(hacc: number | null, fix: boolean | null): Confidence | null {
  if (hacc == null) return null
  if (hacc <= CONFIDENCE_CRITERIA.HIGH.maxHacc && fix !== false) return 'HIGH'
  if (hacc <= CONFIDENCE_CRITERIA.DEGRADED.maxHacc) return 'DEGRADED'
  if (hacc <= CONFIDENCE_CRITERIA.LOW.maxHacc) return 'LOW'
  return 'LOST'
}

/** Adds persistence so a single noisy frame cannot flip the level. */
export class ConfidenceGrader {
  level: Confidence = 'HIGH'
  private candidate: Confidence = 'HIGH'
  private since = 0

  update(t: number, hacc: number | null, fix: boolean | null): Confidence {
    const now = gradeInstant(hacc, fix)
    if (now == null) return this.level
    if (now === this.level) {
      this.candidate = now
      this.since = t
      return this.level
    }
    if (now !== this.candidate) {
      this.candidate = now
      this.since = t
    }
    const needed = rank(now) < rank(this.level) ? 1 : 2
    if (t - this.since >= needed) this.level = now
    return this.level
  }
}
