import { fromLocal } from '@/lib/geo'
import type { Mission, Waypoint } from '@/types'

/** Sample field. Coordinates are demonstration data, not an approved flying site. */
export const LAUNCH = { lat: 11.915, lon: 79.635 }

const wp = (n: number, x: number, y: number, alt: number, speed: number, hold: number): Waypoint => ({
  id: `wp-${n}`, ...fromLocal(LAUNCH, x, y), alt, speed, hold, radius: 2,
})

export const SAMPLE_MISSION: Mission = {
  id: 'VP-DEMO-01',
  name: 'Five-point verification course',
  launch: LAUNCH,
  waypoints: [
    wp(1, 70, 45, 20, 6, 6),
    wp(2, 165, 80, 22, 6, 6),
    wp(3, 130, 185, 25, 6, 38),
    wp(4, -10, 165, 20, 6, 6),
    wp(5, -85, 70, 18, 6, 6),
  ],
  updatedAt: '2026-12-01T00:00:00.000Z',
}

export function emptyMission(): Mission {
  return {
    id: `VP-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    name: 'Untitled mission',
    launch: LAUNCH,
    waypoints: [],
    updatedAt: new Date().toISOString(),
  }
}
