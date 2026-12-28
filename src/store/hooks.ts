import { useMemo } from 'react'
import { evaluateAll, outcome, tally } from '@/engine/verify'
import { DT, liveAt } from '@/sim/simulate'
import { useStore } from './useStore'

/** Live telemetry, re-rendering at clock rate. */
export function useLive() {
  const flight = useStore((s) => s.flight)
  const t = useStore((s) => s.t)
  return useMemo(() => liveAt(flight, t), [flight, t])
}

/** Index of the current sample. Changes twice a second, so charts can depend on it cheaply. */
export function useSampleIndex() {
  return useStore((s) => Math.min(s.flight.samples.length - 1, Math.floor(s.t / DT)))
}

/** Samples the ground station has received so far (frames sent during a link outage are absent). */
export function useReceived() {
  const flight = useStore((s) => s.flight)
  const k = useSampleIndex()
  return useMemo(() => flight.samples.slice(0, k + 1), [flight, k])
}

export function useSeenEvents() {
  const flight = useStore((s) => s.flight)
  const n = useStore((s) => s.flight.events.reduce((c, e) => c + (e.seenAt <= s.t ? 1 : 0), 0))
  return useMemo(() => [...flight.events].sort((a, b) => a.seenAt - b.seenAt || a.t - b.t).slice(0, n), [flight, n])
}

/**
 * The verification layer's view: a recorded log and the verdicts drawn from it.
 * Verdicts exist only once a complete log does (after landing, or from an upload).
 */
export function useVerification() {
  const upload = useStore((s) => s.upload)
  const recorded = useStore((s) => s.recorded)
  const mission = useStore((s) => s.flown)
  const contract = useStore((s) => s.contract)
  const landed = useStore((s) => s.t >= s.flight.duration)
  const log = upload ?? recorded
  const ready = upload != null || landed
  return useMemo(() => {
    const results = evaluateAll(contract, log, mission)
    return { ready, log, mission, results, counts: tally(results), outcome: outcome(results) }
  }, [ready, log, mission, contract])
}
