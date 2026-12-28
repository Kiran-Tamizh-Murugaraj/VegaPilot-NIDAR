import type { ScenarioId, ScenarioOptions } from '@/types'

export const DEFAULT_OPTIONS: Record<ScenarioId, ScenarioOptions> = {
  normal: { windDrift: 1.2, response: 'observed', omissions: { position: false, mode: false, battery: false, navHealth: false } },
  degraded: { windDrift: 1.2, response: 'observed', omissions: { position: false, mode: false, battery: false, navHealth: false } },
  incomplete: { windDrift: 1.2, response: 'observed', omissions: { position: true, mode: true, battery: false, navHealth: false } },
}

export const SCENARIOS: Record<ScenarioId, { n: number; name: string; short: string; summary: string; shows: string }> = {
  normal: {
    n: 1, name: 'Normal flight', short: 'Normal',
    summary: 'Stable telemetry and HIGH navigation confidence. All five waypoints are flown and the log is complete.',
    shows: 'Every requirement has evidence, so the contract can be satisfied.',
  },
  degraded: {
    n: 2, name: 'Degraded navigation', short: 'Degraded',
    summary: 'Interference at WP3 takes confidence from HIGH to DEGRADED to LOW. A warning is raised and a safe response is requested.',
    shows: 'A warning, a request and an observed response are three separate facts, and only the log proves the last one.',
  },
  incomplete: {
    n: 3, name: 'Incomplete flight evidence', short: 'Incomplete',
    summary: 'The mission looks perfect on the live display, but the recorded log is missing fields.',
    shows: 'Missing evidence becomes Not verified, with the reason. It never becomes a pass.',
  },
}
export const SCENARIO_IDS = Object.keys(SCENARIOS) as ScenarioId[]
