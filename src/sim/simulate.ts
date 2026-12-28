import { ConfidenceGrader, LEVEL_INFO, LEVEL_RESPONSE_MODE, rank } from '@/engine/confidence'
import { fromLocal, toLocal } from '@/lib/geo'
import { MODE_LABEL } from '@/lib/format'
import type {
  ConfidenceTransition, EventKind, Flight, FlightEvent, FlightMode, Injection, Mission, MissionStatus,
  Sample, SafetyConditionId, SafetyOccurrence, ScenarioId, ScenarioOptions, Severity,
} from '@/types'

/**
 * Deterministic flight simulator for the demonstration.
 *
 * Produces a telemetry log only. It never talks to hardware, and it is a kinematic
 * stand-in for the aircraft, not a model of the ARIES v3 control loops.
 */
export const DT = 0.5
export const LOW_BATTERY = 25
const MAX_T = 1500

const noise = (t: number, s: number) =>
  0.5 * Math.sin(t * 0.9 + s) + 0.3 * Math.sin(t * 2.3 + s * 1.7) + 0.2 * Math.sin(t * 5.1 + s * 2.9)

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a), 0, 1)

/** 0..1 interference: HIGH, DEGRADED, LOW, DEGRADED, HIGH as in the proposal's timeline. */
function interference(dt: number) {
  if (dt < 0) return 0
  const up = 0.36 * ramp(dt, 0, 4) + 0.54 * ramp(dt, 11, 14)
  const down = 0.54 * ramp(dt, 28, 31) + 0.36 * ramp(dt, 38, 42)
  return Math.max(0, up - down)
}

type Phase = 'pre' | 'takeoff' | 'leg' | 'hold' | 'safe' | 'rtl' | 'land' | 'down'

interface Pending {
  due: number
  mode: FlightMode
  apply: () => void
}

export interface SimInput {
  scenario: ScenarioId
  options: ScenarioOptions
  injections: Injection[]
}

export function simulate(mission: Mission, { scenario, options, injections }: SimInput): Flight {
  const wps = mission.waypoints.map((w) => ({ ...w, ...toLocal(mission.launch, w) }))
  const focusWp = wps.length ? wps.reduce((best, w, i) => (w.hold > wps[best].hold ? i : best), 0) : -1

  const samples: Sample[] = []
  const events: FlightEvent[] = []
  const transitions: ConfidenceTransition[] = []
  const safety: SafetyOccurrence[] = []
  const grader = new ConfidenceGrader()

  let phase: Phase = 'pre'
  let mode: FlightMode = 'STABILISE'
  let armed = false
  let x = 0, y = 0, z = 0, speed = 0, heading = 42, dist = 0
  let battery = 96
  let target = 0, done = 0
  let holdStart = 0, anchorX = 0, anchorY = 0
  let gnssStart = Infinity, gnssOutage = Infinity
  let resume: { phase: Phase; at: number } | null = null
  let recoveredAt = -1
  let endedEarly = false
  let downAt = 0
  let focus: Flight['focus'] = null
  let pending: Pending[] = []
  // Responses mutate state from callbacks, which control-flow narrowing cannot see.
  const inPhase = (...p: Phase[]) => p.includes(phase)
  const inMode = (m: FlightMode) => mode === m
  const resumePoint = () => resume as { phase: Phase; at: number } | null
  let linkDownAt = Infinity
  let unstableAt = Infinity
  let batterySag = -1
  let gnssOcc: SafetyOccurrence | null = null
  let gnssWasOk = true
  let lowBatterySeen = false
  let abortAt = Infinity
  const fired = new Set<string>()
  const respondTo = (c: SafetyConditionId) => injections.find((i) => i.condition === c)?.respond ?? true

  const ev = (t: number, kind: EventKind, severity: Severity, title: string, detail: string, m?: FlightMode) =>
    events.push({ id: `e${events.length}`, t, seenAt: t, kind, severity, title, detail, mode: m })

  const setMode = (t: number, m: FlightMode, why: string) => {
    if (m === mode) return
    ev(t, 'mode', 'info', `Mode changed to ${MODE_LABEL[m]}`, `${MODE_LABEL[mode]} to ${MODE_LABEL[m]}. ${why}`, m)
    mode = m
  }

  const occur = (condition: SafetyConditionId, trigger: string, t: number): SafetyOccurrence => {
    const o: SafetyOccurrence = {
      id: `s${safety.length}`, condition, trigger, detectedAt: t, warnedAt: t,
      requestedAt: null, requestedAction: null, requestedMode: null,
    }
    safety.push(o)
    return o
  }

  const request = (o: SafetyOccurrence | null, t: number, m: FlightMode, action: string, delay: number, apply: () => void) => {
    if (o) {
      o.requestedAt = t
      o.requestedAction = action
      o.requestedMode = m
    }
    ev(t, 'safety', 'warn', `Response requested: ${MODE_LABEL[m]}`, `${action}. A request is not proof that the aircraft responded.`)
    if (Number.isFinite(delay)) pending.push({ due: t + delay, mode: m, apply })
  }

  const goRtl = () => { phase = 'rtl'; resume = null }

  for (let i = 0; i * DT < MAX_T; i++) {
    const t = i * DT

    // Operator- or judge-triggered conditions
    for (const inj of injections) {
      if (fired.has(inj.id) || t < inj.t || !armed || (phase as Phase) === 'down') continue
      fired.add(inj.id)
      const delay = inj.respond ? 1.5 : Infinity
      if (inj.condition === 'battery') batterySag = t
      if (inj.condition === 'link') linkDownAt = t
      if (inj.condition === 'gnss') gnssOutage = t
      if (inj.condition === 'unstable') unstableAt = t
      if (inj.condition === 'abort') {
        ev(t, 'safety', 'critical', 'Mission abort requested', 'Simulated operator abort. No aircraft command was sent.')
        endedEarly = true
        request(occur('abort', 'Operator abort (simulated)', t), t, 'POS_HOLD', 'Hold position, then return to launch', delay, () => {
          phase = 'safe'; anchorX = x; anchorY = y; resume = null; abortAt = t + 6
        })
      }
      if (inj.condition === 'rtl') {
        ev(t, 'safety', 'warn', 'Return to launch requested', 'Simulated operator request. No aircraft command was sent.')
        endedEarly = true
        request(occur('rtl', 'Operator request (simulated)', t), t, 'RTL', 'Return to launch and land', delay, goRtl)
      }
      if (inj.condition === 'emergency') {
        ev(t, 'safety', 'critical', 'Return not possible', 'Simulated condition that prevents a return to launch.')
        endedEarly = true
        request(occur('emergency', 'Return not possible (simulated)', t), t, 'LAND', 'Controlled descent at the current position', delay, () => {
          phase = 'land'; resume = null
        })
      }
    }

    // Autopilot responses that come due
    for (const p of pending.filter((q) => t >= q.due)) {
      if ((phase as Phase) !== 'down') {
        setMode(t, p.mode, 'Recorded after a response request.')
        p.apply()
      }
    }
    pending = pending.filter((q) => t < q.due)

    if (abortAt <= t && inPhase('safe')) { setMode(t, 'RTL', 'Returning after abort.'); goRtl(); abortAt = Infinity }

    // Navigation sensors and estimator
    const q = interference(t - gnssStart)
    let sats = Math.round(17 - q * 11 + noise(t, 4) * 0.8)
    let hacc = 0.75 + q * 5.4 + 0.12 * noise(t, 7)
    let fix = true
    const out = t - gnssOutage
    if (out >= 0 && out < 26) {
      const lost = out < 20
      fix = !lost
      sats = lost ? 0 : Math.round(6 + (out - 20) * 1.8)
      hacc = lost ? 0.75 + out * 0.27 : 6.1 - (out - 20) * 0.9
    }
    const before = grader.level
    const confidence = grader.update(t, hacc, fix)

    const gnssOk = fix && sats >= 10
    if (gnssOk !== gnssWasOk) {
      if (gnssOk) ev(t, 'gnss', 'good', 'GNSS recovered', `${sats} satellites in use.`)
      else ev(t, 'gnss', 'warn', fix ? 'GNSS quality reduced' : 'GNSS fix lost',
        fix ? `${sats} satellites in use.` : 'Estimator is coasting on inertial data. Confidence is graded on uncertainty, not on GNSS alone.')
      gnssWasOk = gnssOk
    }

    if (confidence !== before) {
      const worse = rank(confidence) < rank(before)
      const respMode = worse ? LEVEL_RESPONSE_MODE[confidence] : null
      transitions.push({
        id: `c${transitions.length}`, t, from: before, to: confidence, hacc, sats, fix,
        warning: worse ? `Navigation confidence ${confidence}` : null,
        requested: worse ? (respMode ? `${MODE_LABEL[respMode]} (safe response)` : 'Alert operator, reassess progression') : null,
        requestedMode: respMode,
      })
      ev(t, 'confidence', worse ? (confidence === 'DEGRADED' ? 'warn' : 'critical') : 'good',
        `Navigation confidence ${before} to ${confidence}`,
        `${LEVEL_INFO[confidence].meaning} Uncertainty ${hacc.toFixed(1)} m, ${sats} satellites.`)
      if (worse && armed) {
        gnssOcc ??= occur('gnss', `Navigation confidence fell to ${confidence}`, t)
        if (respMode && inPhase('leg', 'hold', 'takeoff', 'safe')) {
          const injected = Number.isFinite(gnssOutage)
          const delay = injected
            ? respondTo('gnss') ? 2 : Infinity
            : { observed: 2.5, late: 9, none: Infinity }[options.response]
          const back = phase
          request(gnssOcc, t, respMode, respMode === 'LAND' ? 'Land under failsafe' : 'Hold altitude until the estimate recovers', delay, () => {
            if (respMode === 'LAND') { phase = 'land'; endedEarly = true; return }
            resume = { phase: (back as Phase) === 'safe' ? 'leg' : back, at: Infinity }
            phase = 'safe'; anchorX = x; anchorY = y
          })
        }
      }
    }
    if (inPhase('safe') && inMode('ALT_HOLD') && confidence === 'HIGH') {
      if (recoveredAt < 0) recoveredAt = t
      const point = resumePoint()
      if (t - recoveredAt >= 2 && point && t < unstableAt) {
        ev(t, 'mission', 'info', 'Mission resumed', 'Navigation confidence returned to HIGH.')
        const heldEnough = point.phase === 'hold' && t - holdStart >= wps[target].hold
        setMode(t, 'AUTO', 'Mission resumed.')
        phase = 'leg'
        if (heldEnough) {
          ev(t, 'mission', 'warn', `WP${target + 1} hold ended`, 'The planned hold elapsed during the safe response. Only the log can show whether the hold was met.')
          if (focus && focus.to === 0) focus.to = t
          done = target + 1
          target++
        }
        resume = null
        if (target >= wps.length) phase = 'rtl'
        if (phase === 'rtl') setMode(t, 'RTL', 'Planned return after the last waypoint.')
      }
    } else recoveredAt = -1

    // Battery
    if (armed) battery -= DT * (batterySag >= 0 && battery > 24 ? 9 : 0.055 + speed * 0.006 + (z > 0.3 ? 0.03 : 0))
    if (armed && !lowBatterySeen && battery < LOW_BATTERY) {
      lowBatterySeen = true
      ev(t, 'battery', 'critical', 'Low battery', `${battery.toFixed(0)}% remaining, below the illustrative ${LOW_BATTERY}% threshold.`)
      const o = occur('battery', `Battery below ${LOW_BATTERY}%`, t)
      endedEarly = true
      if (phase !== 'land' && phase !== 'rtl') request(o, t, 'RTL', 'Return to launch and land', respondTo('battery') ? 1.5 : Infinity, goRtl)
    }

    // Command link
    const linkOut = t - linkDownAt
    const link = !(linkOut >= 0 && linkOut < 14)
    if (linkOut === 0) ev(t, 'link', 'critical', 'Command link lost', 'Ground station stopped receiving telemetry. The onboard log continues.')
    if (linkOut === 2.5) {
      endedEarly = true
      request(occur('link', 'No link for 2.5 s', t), t, 'RTL', 'Return to launch and land', respondTo('link') ? 1.5 : Infinity, goRtl)
    }
    if (linkOut === 14) ev(t, 'link', 'good', 'Command link restored', 'Telemetry resumed. Events recorded during the outage are now visible.')

    // Attitude upset
    const upset = t - unstableAt
    const shaking = upset >= 0 && upset < 7
    if (upset === 1.5) {
      ev(t, 'safety', 'critical', 'Unstable attitude', 'Roll exceeded the illustrative 30° limit.')
      const back = phase
      request(occur('unstable', 'Roll above 30°', t), t, 'ALT_HOLD', 'Level the aircraft and hold altitude', respondTo('unstable') ? 1.5 : Infinity, () => {
        if (back === 'leg' || back === 'hold' || back === 'takeoff') { resume = { phase: 'leg', at: 0 }; phase = 'safe'; anchorX = x; anchorY = y }
      })
    }
    if (upset === 7) unstableAt = -1e9

    // Kinematics
    const px = x, py = y
    let climbTo = z
    let status: MissionStatus = 'In progress'
    if (phase === 'pre') {
      status = 'Pre-flight'
      if (t === 0) ev(t, 'mission', 'info', 'Pre-flight checks', 'Simulated sensor, link and battery checks passed.')
      if (t === 4) { armed = true; ev(t, 'mission', 'info', 'Armed', 'Simulated arming. No aircraft command was sent.') }
      if (t === 7) {
        setMode(t, 'AUTO', 'Mission started.')
        ev(t, 'mission', 'info', 'Takeoff', `Climbing to ${wps[0]?.alt ?? 10} m.`)
        phase = wps.length ? 'takeoff' : 'land'
      }
    } else if (phase === 'takeoff') {
      climbTo = wps[0].alt
      if (Math.abs(z - climbTo) < 0.3) phase = 'leg'
    } else if (phase === 'leg' || phase === 'rtl') {
      const isRtl = phase === 'rtl'
      const goal = isRtl ? { x: 0.9, y: -0.6, alt: Math.max(z, 12), speed: 6 } : wps[target]
      climbTo = goal.alt
      const dx = goal.x - x, dy = goal.y - y
      const d = Math.hypot(dx, dy)
      const want = Math.min(goal.speed, Math.sqrt(2 * 1.4 * d))
      speed += clamp(want - speed, -1.6 * DT * 2, 1.4 * DT)
      const step = Math.min(d, speed * DT)
      if (d > 0.01) {
        x += (dx / d) * step
        y += (dy / d) * step
        const brg = (Math.atan2(dx, dy) * 180) / Math.PI
        const turn = ((brg - heading + 540) % 360) - 180
        heading = (heading + clamp(turn, -45 * DT, 45 * DT) + 360) % 360
      }
      if (isRtl) {
        status = 'Returning'
        if (d < 0.6) { setMode(t, 'LAND', 'Over the launch point.'); phase = 'land' }
      } else if (d < 0.6 && Math.abs(z - goal.alt) < 0.6) {
        phase = 'hold'; holdStart = t; anchorX = goal.x; anchorY = goal.y
        ev(t, 'mission', 'info', `Arrived at WP${target + 1}`, `Holding for ${wps[target].hold} s.`)
        if (wps[target].hold >= 20) setMode(t, 'POS_HOLD', `Position hold at WP${target + 1}.`)
        if (target === focusWp) {
          focus = { wp: target + 1, from: t, to: 0 }
          if (scenario === 'degraded') gnssStart = t + 5
        }
      }
    } else if (phase === 'hold') {
      status = 'Holding'
      const w = wps[target]
      climbTo = w.alt
      const th = t - holdStart
      const amp = target === focusWp ? options.windDrift : 0.5
      const wantX = anchorX + amp * Math.sin(0.22 * th) * 0.8
      const wantY = anchorY + amp * Math.sin(0.22 * th) * 0.6
      x += (wantX - x) * 0.5
      y += (wantY - y) * 0.5
      if (th >= w.hold) {
        done = target + 1
        ev(t, 'mission', 'good', `WP${target + 1} complete`, `Held for ${Math.round(th)} s.`)
        if (target === focusWp && focus) focus.to = t
        target++
        if (target >= wps.length) {
          phase = 'rtl'
          const o = occur('rtl', 'Planned end of mission', t)
          o.warnedAt = null; o.requestedAt = t; o.requestedMode = 'RTL'; o.requestedAction = 'Return to launch and land'
          setMode(t, 'RTL', 'Planned return after the last waypoint.')
        } else { phase = 'leg'; setMode(t, 'AUTO', `Proceeding to WP${target + 1}.`) }
      }
    } else if (inPhase('safe')) {
      status = 'Safe response'
      const k = inMode('ALT_HOLD') ? 0.12 : 0
      x += k * DT; y += k * 0.5 * DT
      if (inMode('ALT_HOLD') && unstableAt === -1e9 && resumePoint()?.at === 0 && confidence === 'HIGH') {
        ev(t, 'mission', 'info', 'Mission resumed', 'Attitude is back within limits.')
        setMode(t, 'AUTO', 'Mission resumed.')
        phase = 'leg'; resume = null
      }
    } else if (phase === 'land') {
      status = 'Landing'
      climbTo = 0
      if (z <= 0.05 && t > 8) {
        phase = 'down'; downAt = t; z = 0
        ev(t, 'mission', 'good', 'Touchdown', `${Math.hypot(x, y).toFixed(1)} m from the launch point.`)
      }
    }
    if (phase === 'down') {
      status = endedEarly || done < wps.length ? 'Ended early' : 'Complete'
      if (t === downAt + 2) { armed = false; ev(t, 'mission', 'info', 'Disarmed', 'Motors stopped (simulated).') }
    }

    const rate = phase === 'land' ? (z > 8 ? 2.2 : 0.9) : phase === 'takeoff' ? 2.2 : 1
    if (phase !== 'pre' && phase !== 'down') z += clamp(climbTo - z, -rate * DT, rate * DT)
    const moved = Math.hypot(x - px, y - py)
    if (phase !== 'leg' && phase !== 'rtl') speed = moved / DT
    dist += moved

    // Logged estimate = position + estimator error that grows with uncertainty
    const flying = z > 0.2
    const e = flying ? 0.22 * hacc : 0.08
    const est = fromLocal(mission.launch, x + e * noise(t, 1), y + e * noise(t, 2))
    const calm = flying ? 1 : 0.1
    const roll = shaking ? 36 * Math.sin(upset * 4.4) : calm * (1.6 * noise(t, 11) + (phase === 'leg' ? 2.2 * noise(t * 0.4, 5) : 0))
    const pitch = shaking ? 14 * Math.sin(upset * 3.1) : calm * (1.1 * noise(t, 13) - speed * 1.15)
    samples.push({
      i, t, lat: est.lat, lon: est.lon,
      alt: Math.max(0, z + (flying ? 0.14 * noise(t, 3) : 0)),
      speed, heading, roll, pitch, yaw: heading > 180 ? heading - 360 : heading,
      battery: Math.max(0, battery), voltage: 13.6 + 3.1 * (battery / 100) - speed * 0.02,
      signal: link ? clamp(97 - Math.hypot(x, y) * 0.07 + 2 * noise(t, 9), 0, 100) : 0,
      link, fix, sats, hacc, confidence, mode, armed, status,
      target: Math.min(target, Math.max(0, wps.length - 1)) + 1, done, dist,
    })

    if (phase === 'down' && t >= downAt + 6) break
  }

  const outage = samples.filter((s) => !s.link)
  if (outage.length) {
    const back = outage[outage.length - 1].t + DT
    for (const e of events) if (e.kind !== 'link' && e.t > outage[0].t && e.t < back) e.seenAt = back
  }
  if (focus && focus.to === 0) focus.to = focus.from + 30

  return { mission, samples, events, transitions, safety, duration: samples[samples.length - 1].t, focus }
}

/** What the live display shows at time t: interpolated, and frozen while the link is down. */
export function liveAt(flight: Flight, t: number): Sample & { stale: number } {
  const n = flight.samples.length
  let k = clamp(Math.floor(t / DT), 0, n - 1)
  const at = flight.samples[k]
  if (!at.link) {
    while (k > 0 && !flight.samples[k].link) k--
    return { ...flight.samples[k], link: false, signal: 0, stale: t - flight.samples[k].t }
  }
  const nx = flight.samples[Math.min(n - 1, k + 1)]
  const f = clamp((t - at.t) / DT, 0, 1)
  const mix = (a: number, b: number) => a + (b - a) * f
  return {
    ...at, t,
    lat: mix(at.lat, nx.lat), lon: mix(at.lon, nx.lon), alt: mix(at.alt, nx.alt), speed: mix(at.speed, nx.speed),
    roll: mix(at.roll, nx.roll), pitch: mix(at.pitch, nx.pitch), battery: mix(at.battery, nx.battery),
    heading: (at.heading + (((nx.heading - at.heading + 540) % 360) - 180) * f + 360) % 360,
    stale: 0,
  }
}
