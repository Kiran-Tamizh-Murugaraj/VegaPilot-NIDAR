import type { ComponentRecord } from '@/types'

const rec = (id: string, slot: string, role: string, note: string, p: Partial<ComponentRecord> = {}): ComponentRecord => ({
  id, slot, role, make: '', model: '', manufacturer: '', country: '', supplier: '',
  documents: 'Not received', organiserListed: 'Unknown', note, ...p,
})

/** Placeholder inventory. Blank fields are unknown on purpose: nothing here has been verified. */
export const DEFAULT_COMPONENTS: ComponentRecord[] = [
  rec('aries', 'ARIES v3 / VEGA', 'Sole processing platform for every autopilot function', 'Organiser-supplied. Compatibility to be confirmed.', { model: 'ARIES v3', supplier: 'NIDAR organisers', organiserListed: 'Listed' }),
  rec('imu', 'IMU', 'Measures motion and orientation', 'Approved model pending.'),
  rec('gnss', 'GNSS', 'Provides positioning data', 'Approved model pending.'),
  rec('esc', 'ESCs', 'Drive the motors from autopilot outputs', 'Approved model pending.'),
  rec('motors', 'Motors', 'Produce propulsion', 'Approved model pending.'),
  rec('comms', 'Communication module', 'Connects aircraft and ground station', 'Interface pending confirmation.'),
  rec('power', 'Battery and power system', 'Supplies electrical power', 'Specification pending.'),
  rec('airframe', 'Airframe', 'Standard frame prescribed by the organisers', 'Per organiser specification.'),
]

export type Compliance = 'compliant' | 'incomplete' | 'noncompliant'

const BOM: { key: keyof ComponentRecord; label: string }[] = [
  { key: 'make', label: 'make' }, { key: 'model', label: 'model' }, { key: 'manufacturer', label: 'manufacturer' },
  { key: 'country', label: 'country of origin' }, { key: 'supplier', label: 'supplier' },
]

export function bomStatus(c: ComponentRecord) {
  const missing = BOM.filter((f) => !String(c[f.key]).trim()).map((f) => f.label)
  return { filled: BOM.length - missing.length, total: BOM.length, missing }
}

const isChina = (s: string) => /^(china|prc|cn|people'?s republic of china|hong kong|made in china)$/i.test(s.trim())

/** Same rule as the contract engine: missing records are never treated as compliant. */
export function compliance(c: ComponentRecord): { status: Compliance; reason: string } {
  if (isChina(c.country)) return { status: 'noncompliant', reason: 'Chinese-origin components lead to disqualification (Brief, section 3).' }
  if (c.organiserListed === 'Not listed') return { status: 'noncompliant', reason: 'Not on the organiser component list (Brief, sections 3 and 11).' }
  const { missing } = bomStatus(c)
  const need = [
    ...(missing.length ? [`BOM needs ${missing.join(', ')}`] : []),
    ...(c.documents !== 'Received' ? ['supporting documents not received'] : []),
    ...(c.organiserListed === 'Unknown' ? ['organiser listing not checked'] : []),
  ]
  if (need.length) return { status: 'incomplete', reason: `${need.join('; ')}.`.replace(/^./, (x) => x.toUpperCase()) }
  return { status: 'compliant', reason: 'BOM complete, listed by the organisers, documents received.' }
}
