import type { Requirement, RequirementType, ScenarioId } from '@/types'

const base = (id: string, type: RequirementType, name: string, p: Partial<Requirement> = {}): Requirement => ({
  id, type, name, waypoint: 3, tolerance: 3, duration: 30, mode: 'POS_HOLD', level: 'DEGRADED', confirmed: false, ...p,
})

export function newRequirement(id: string): Requirement {
  return base(id, 'position_hold', 'New requirement')
}

/** Illustrative figures. Every one stays marked unconfirmed until checked against the official rulebook. */
export function defaultContract(scenario: ScenarioId): Requirement[] {
  const list = [
    base('R-01', 'position_hold', 'Position hold at WP3', { tolerance: 3, duration: 30 }),
    base('R-02', 'altitude_hold', 'Altitude hold at WP3', { tolerance: 1, duration: 30 }),
    base('R-03', 'waypoint_reached', 'All waypoints reached', { waypoint: 0, tolerance: 2, duration: 5 }),
    base('R-04', 'mode_entered', 'Position hold mode entered', { mode: 'POS_HOLD' }),
    base('R-05', 'mode_entered', 'Return to launch entered', { mode: 'RTL' }),
    base('R-06', 'nav_confidence', 'Navigation confidence maintained', { level: 'DEGRADED' }),
    base('R-07', 'battery_reserve', 'Battery reserve at landing', { tolerance: 30 }),
    base('R-08', 'landing_accuracy', 'Landing at the launch point', { tolerance: 3 }),
  ]
  if (scenario === 'degraded') list.push(base('R-09', 'safe_response', 'Safe response to low confidence', { duration: 5 }))
  return list
}
