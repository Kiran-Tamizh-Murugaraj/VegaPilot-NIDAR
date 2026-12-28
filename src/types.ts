export type Confidence = 'HIGH' | 'DEGRADED' | 'LOW' | 'LOST'
export type FlightMode = 'STABILISE' | 'ALT_HOLD' | 'POS_HOLD' | 'AUTO' | 'RTL' | 'LAND'
export type ScenarioId = 'normal' | 'degraded' | 'incomplete'
export type MissionStatus =
  | 'Pre-flight' | 'In progress' | 'Holding' | 'Safe response' | 'Returning' | 'Landing' | 'Complete' | 'Ended early'

export interface Waypoint {
  id: string
  lat: number
  lon: number
  /** metres above launch */
  alt: number
  /** m/s towards this waypoint */
  speed: number
  /** seconds to hold on arrival */
  hold: number
  /** acceptance radius in metres */
  radius: number
}

export interface Mission {
  id: string
  name: string
  launch: { lat: number; lon: number }
  waypoints: Waypoint[]
  updatedAt: string
}

/** One telemetry frame. In a recorded log any field may be null (not recorded). */
export interface Sample {
  i: number
  t: number
  lat: number
  lon: number
  alt: number
  speed: number
  heading: number
  roll: number
  pitch: number
  yaw: number
  battery: number
  voltage: number
  signal: number
  link: boolean
  fix: boolean
  sats: number
  hacc: number
  confidence: Confidence
  mode: FlightMode
  armed: boolean
  status: MissionStatus
  target: number
  done: number
  dist: number
}

export type LogSample = { i: number; t: number } & {
  [K in Exclude<keyof Sample, 'i' | 't'>]: Sample[K] | null
}

export type EventKind = 'mission' | 'mode' | 'gnss' | 'confidence' | 'battery' | 'link' | 'safety'
export type Severity = 'info' | 'good' | 'warn' | 'critical'

export interface FlightEvent {
  id: string
  t: number
  /** when the ground station would first see it (later than t after a link outage) */
  seenAt: number
  kind: EventKind
  severity: Severity
  title: string
  detail: string
  mode?: FlightMode
}

export interface ConfidenceTransition {
  id: string
  t: number
  from: Confidence
  to: Confidence
  hacc: number
  sats: number
  fix: boolean
  warning: string | null
  requested: string | null
  requestedMode: FlightMode | null
}

export type SafetyConditionId = 'battery' | 'link' | 'gnss' | 'unstable' | 'abort' | 'rtl' | 'emergency'

export interface SafetyOccurrence {
  id: string
  condition: SafetyConditionId
  trigger: string
  detectedAt: number
  warnedAt: number | null
  requestedAt: number | null
  requestedAction: string | null
  requestedMode: FlightMode | null
}

export interface Injection {
  id: string
  condition: SafetyConditionId
  t: number
  /** whether the simulated autopilot actually carries out the requested response */
  respond: boolean
}

export type ResponseOutcome = 'observed' | 'late' | 'none'

export interface Omissions {
  position: boolean
  mode: boolean
  battery: boolean
  navHealth: boolean
}

export interface ScenarioOptions {
  windDrift: number
  response: ResponseOutcome
  omissions: Omissions
}

export interface Flight {
  mission: Mission
  samples: Sample[]
  events: FlightEvent[]
  transitions: ConfidenceTransition[]
  safety: SafetyOccurrence[]
  duration: number
  /** arrival-to-departure window at the longest planned hold */
  focus: { wp: number; from: number; to: number } | null
}

export interface RecordedLog {
  label: string
  origin: 'simulation' | 'upload'
  samples: LogSample[]
  events: FlightEvent[]
  notes: string[]
}

export type StreamId = 'position' | 'altitude' | 'mode' | 'battery' | 'navHealth' | 'attitude' | 'events'

export type RequirementType =
  | 'position_hold' | 'altitude_hold' | 'waypoint_reached' | 'mode_entered'
  | 'nav_confidence' | 'safe_response' | 'battery_reserve' | 'landing_accuracy'

export interface Requirement {
  id: string
  type: RequirementType
  name: string
  /** waypoint number (1-based); 0 = every planned waypoint */
  waypoint: number
  tolerance: number
  duration: number
  mode: FlightMode
  level: Confidence
  /** true once the team has checked the figure against the official rulebook */
  confirmed: boolean
}

export type Verdict = 'PASSED' | 'FAILED' | 'NOT_VERIFIED'

export interface EvidenceRef {
  stream: StreamId
  from: number
  to: number
  /** sample index range in the log */
  iFrom: number
  iTo: number
  note: string
  kind: 'supports' | 'contradicts' | 'missing'
}

export interface Result {
  req: Requirement
  verdict: Verdict
  expected: string
  actual: string
  toleranceText: string
  method: string
  source: string
  reason: string
  /** mission time the verdict rests on, null when no record exists */
  at: number | null
  evidence: EvidenceRef[]
  series?: { label: string; unit: string; limit: number; limitKind: 'max' | 'min'; points: { t: number; v: number | null }[] }
}

export type DocStatus = 'Not received' | 'Requested' | 'Received'

export interface ComponentRecord {
  id: string
  slot: string
  role: string
  make: string
  model: string
  manufacturer: string
  country: string
  supplier: string
  documents: DocStatus
  organiserListed: 'Unknown' | 'Listed' | 'Not listed'
  note: string
}
