import { describe, expect, it } from 'vitest'
import { defaultContract } from '@/data/contract'
import { DEFAULT_COMPONENTS, compliance } from '@/data/hardware'
import { SAMPLE_MISSION } from '@/data/mission'
import { DEFAULT_OPTIONS } from '@/data/scenarios'
import { simulate } from '@/sim/simulate'
import { LogFormatError, STREAMS, parseLog, recordLog, toCsv, toJson } from './log'
import { observe } from './safety'
import { evaluateAll } from './verify'
import type { Injection, Omissions, ScenarioId, ScenarioOptions } from '@/types'

const run = (id: ScenarioId, o: Partial<ScenarioOptions> = {}, injections: Injection[] = []) => {
  const options = { ...DEFAULT_OPTIONS[id], ...o }
  const flight = simulate(SAMPLE_MISSION, { scenario: id, options, injections })
  const log = recordLog(flight, options.omissions)
  const results = evaluateAll(defaultContract(id), log, SAMPLE_MISSION)
  return { flight, log, results, v: Object.fromEntries(results.map((r) => [r.req.id, r.verdict])) }
}
const none: Omissions = { position: false, mode: false, battery: false, navHealth: false }

describe('scenarios', () => {
  it('normal flight satisfies the whole contract', () => {
    const { v, flight } = run('normal')
    expect(Object.values(v).every((x) => x === 'PASSED'), JSON.stringify(v)).toBe(true)
    expect(flight.samples.at(-1)!.status).toBe('Complete')
    expect(flight.transitions).toHaveLength(0)
  })
  it('degraded navigation goes HIGH, DEGRADED, LOW, DEGRADED, HIGH', () => {
    const { v, flight } = run('degraded')
    expect(flight.transitions.map((t) => t.to)).toEqual(['DEGRADED', 'LOW', 'DEGRADED', 'HIGH'])
    expect(v).toMatchObject({ 'R-01': 'NOT_VERIFIED', 'R-02': 'PASSED', 'R-03': 'PASSED', 'R-06': 'FAILED', 'R-09': 'PASSED' })
    expect(flight.samples.at(-1)!.status).toBe('Complete')
  })
  it('late or absent responses fail the safe-response requirement', () => {
    expect(run('degraded', { response: 'late' }).v['R-09']).toBe('FAILED')
    expect(run('degraded', { response: 'none' }).v['R-09']).toBe('FAILED')
  })
  it('incomplete evidence is not verified', () => {
    const { v } = run('incomplete')
    expect(v).toMatchObject({ 'R-01': 'NOT_VERIFIED', 'R-04': 'NOT_VERIFIED', 'R-05': 'NOT_VERIFIED', 'R-02': 'PASSED', 'R-03': 'PASSED', 'R-07': 'PASSED' })
  })
  it('excess wind drift fails the position hold', () => {
    expect(run('normal', { windDrift: 5 }).v['R-01']).toBe('FAILED')
  })
})

describe('no false passes', () => {
  it('removing any stream never improves a verdict and never yields a pass from absent data', () => {
    const { log, results } = run('degraded')
    for (const st of STREAMS) {
      const cut = { ...log, samples: log.samples.map((s) => ({ ...s, ...Object.fromEntries(st.fields.map((f) => [f, null])), ...(st.id === 'navHealth' ? { confidence: null } : {}) })) }
      const after = evaluateAll(defaultContract('degraded'), cut, SAMPLE_MISSION)
      after.forEach((r, i) => {
        if (r.verdict === 'PASSED') expect(results[i].verdict, `${r.req.id} without ${st.id}`).toBe('PASSED')
        if (r.source.includes(st.label)) expect(r.verdict, `${r.req.id} without ${st.id}`).not.toBe('PASSED')
      })
    }
  })
  it('an empty log verifies nothing', () => {
    const { log } = run('normal')
    expect(evaluateAll(defaultContract('degraded'), { ...log, samples: [] }, SAMPLE_MISSION).every((r) => r.verdict === 'NOT_VERIFIED')).toBe(true)
  })
  it('a truncated log cannot pass landing or battery checks', () => {
    const { log } = run('normal')
    const r = evaluateAll(defaultContract('normal'), { ...log, samples: log.samples.slice(0, 200) }, SAMPLE_MISSION)
    expect(r.find((x) => x.req.id === 'R-07')!.verdict).toBe('NOT_VERIFIED')
    expect(r.find((x) => x.req.id === 'R-08')!.verdict).toBe('NOT_VERIFIED')
  })
  it('a response that was never exercised is not a pass', () => {
    const { log } = run('normal')
    expect(evaluateAll(defaultContract('degraded'), log, SAMPLE_MISSION).at(-1)!.verdict).toBe('NOT_VERIFIED')
  })
})

describe('safety injections', () => {
  const conditions = ['battery', 'link', 'gnss', 'unstable', 'abort', 'rtl', 'emergency'] as const
  for (const condition of conditions) {
    it(`${condition}: request and observation are separate`, () => {
      const inj = (respond: boolean): Injection[] => [{ id: 'x', condition, t: 40, respond }]
      const a = run('normal', {}, inj(true))
      const occ = a.flight.safety.find((s) => s.condition === condition)!
      expect(occ?.requestedAt, JSON.stringify(a.flight.safety)).not.toBeNull()
      expect(observe(occ, a.log).check).toBe('verified')
      expect(a.flight.samples.at(-1)!.armed).toBe(false)
      const b = run('normal', {}, inj(false))
      expect(observe(b.flight.safety.find((s) => s.condition === condition)!, b.log).check).toBe('not_observed')
      // history before the injection is unchanged
      const ref = run('normal').flight.samples
      expect(a.flight.samples.slice(0, 80)).toEqual(ref.slice(0, 80))
    })
  }
  it('GNSS loss degrades confidence without going straight to LOST', () => {
    const { flight } = run('normal', {}, [{ id: 'x', condition: 'gnss', t: 40, respond: true }])
    expect(flight.transitions[0].to).toBe('DEGRADED')
    expect(flight.transitions.some((t) => t.to === 'LOST')).toBe(false)
  })
})

describe('log import', () => {
  it('round-trips JSON and CSV with the same verdicts', () => {
    const { log, v } = run('incomplete', { omissions: { ...none, position: true } })
    for (const [name, text] of [['a.json', toJson(log, 'M')], ['a.csv', toCsv(log)]] as const) {
      const back = parseLog(name, text)
      const r = evaluateAll(defaultContract('incomplete'), back, SAMPLE_MISSION)
      expect(Object.fromEntries(r.map((x) => [x.req.id, x.verdict]))).toEqual(v)
    }
  })
  it('rejects unusable files with a clear error', () => {
    for (const [n, t] of [['a.bin', 'x'], ['a.json', '{oops'], ['a.json', '{"a":1}'], ['a.csv', 'lat,lon\n1,2'], ['a.csv', ''], ['a.csv', 't,lat\n' + '1,2\n'.repeat(12)]]) {
      expect(() => parseLog(n, t)).toThrow(LogFormatError)
    }
  })
})

describe('hardware compliance', () => {
  it('placeholders are incomplete, Chinese origin is non-compliant', () => {
    expect(DEFAULT_COMPONENTS.every((c) => compliance(c).status === 'incomplete')).toBe(true)
    expect(compliance({ ...DEFAULT_COMPONENTS[1], country: 'China' }).status).toBe('noncompliant')
  })
})
