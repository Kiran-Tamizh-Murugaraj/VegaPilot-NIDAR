import { create } from 'zustand'
import { defaultContract } from '@/data/contract'
import { DEFAULT_COMPONENTS } from '@/data/hardware'
import { SAMPLE_MISSION } from '@/data/mission'
import { DEFAULT_OPTIONS, SCENARIOS } from '@/data/scenarios'
import { recordLog } from '@/engine/log'
import { download } from '@/lib/format'
import { simulate } from '@/sim/simulate'
import type {
  ComponentRecord, Flight, Injection, Mission, RecordedLog, Requirement, SafetyConditionId, ScenarioId, ScenarioOptions, Severity,
} from '@/types'

export interface Toast { id: number; severity: Severity; title: string; detail?: string }

interface State {
  scenario: ScenarioId
  options: Record<ScenarioId, ScenarioOptions>
  injections: Injection[]
  /** mission being edited in the planner */
  draft: Mission
  /** mission the current simulated flight uses */
  flown: Mission
  saved: Mission[]
  contract: Requirement[]
  contractEdited: boolean
  components: ComponentRecord[]
  flight: Flight
  recorded: RecordedLog
  upload: RecordedLog | null
  t: number
  playing: boolean
  rate: number
  readAt: number
  toasts: Toast[]

  tick: (dt: number) => void
  seek: (t: number) => void
  setPlaying: (p: boolean) => void
  setRate: (r: number) => void
  finish: () => void
  setScenario: (id: ScenarioId, startAt?: number) => void
  setOptions: (o: Partial<ScenarioOptions>) => void
  inject: (c: SafetyConditionId, respond: boolean) => void
  clearInjections: () => void
  resetDemo: () => void
  setDraft: (m: Mission) => void
  saveDraft: () => void
  deleteSaved: (id: string) => void
  flyDraft: () => void
  setContract: (r: Requirement[]) => void
  resetContract: () => void
  setUpload: (l: RecordedLog | null) => void
  upsertComponent: (c: ComponentRecord) => void
  removeComponent: (id: string) => void
  resetComponents: () => void
  markRead: () => void
  toast: (severity: Severity, title: string, detail?: string) => void
  dismiss: (id: number) => void
}

const KEY = 'vegapilot.v1'
function load(): { saved?: Mission[]; components?: ComponentRecord[] } {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      saved: Array.isArray(d?.saved) ? d.saved : undefined,
      components: Array.isArray(d?.components) ? d.components : undefined,
    }
  } catch { return {} }
}
/** Returns false if the browser refused to store (private mode, quota). */
function persist(s: Pick<State, 'saved' | 'components'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ saved: s.saved, components: s.components }))
    return true
  } catch { return false }
}

function build(flown: Mission, scenario: ScenarioId, options: ScenarioOptions, injections: Injection[]) {
  const flight = simulate(flown, { scenario, options, injections })
  return { flight, recorded: recordLog(flight, options.omissions) }
}

let toastId = 0
const boot = load()
const START = 74 // open mid-mission so the first view is already meaningful

export const useStore = create<State>((set, get) => ({
  scenario: 'normal',
  options: structuredClone(DEFAULT_OPTIONS),
  injections: [],
  draft: SAMPLE_MISSION,
  flown: SAMPLE_MISSION,
  saved: boot.saved ?? [],
  contract: defaultContract('normal'),
  contractEdited: false,
  components: boot.components ?? DEFAULT_COMPONENTS,
  ...build(SAMPLE_MISSION, 'normal', DEFAULT_OPTIONS.normal, []),
  upload: null,
  t: START,
  playing: true,
  rate: 1,
  readAt: 0,
  toasts: [],

  tick: (dt) => {
    const s = get()
    if (!s.playing) return
    const next = Math.min(s.flight.duration, s.t + dt * s.rate)
    for (const e of s.flight.events) {
      if (e.seenAt > s.t && e.seenAt <= next && (e.severity === 'warn' || e.severity === 'critical')) get().toast(e.severity, e.title, e.detail)
    }
    set({ t: next })
    if (next >= s.flight.duration) {
      set({ playing: false })
      get().toast('good', 'Flight complete', 'The recorded log has been checked against the mission contract.')
    }
  },
  seek: (t) => set((s) => ({ t: Math.max(0, Math.min(s.flight.duration, t)) })),
  setPlaying: (playing) => set((s) => ({ playing, t: playing && s.t >= s.flight.duration ? 0 : s.t })),
  setRate: (rate) => set({ rate }),
  finish: () => set((s) => ({ t: s.flight.duration, playing: false })),

  setScenario: (scenario, startAt = 0) => set((s) => ({
    scenario, injections: [], upload: null, t: startAt, playing: true, readAt: startAt, toasts: [],
    contract: s.contractEdited ? s.contract : defaultContract(scenario),
    ...build(s.flown, scenario, s.options[scenario], []),
  })),
  setOptions: (o) => set((s) => {
    const next = { ...s.options[s.scenario], ...o }
    const wasDone = s.t >= s.flight.duration
    const b = build(s.flown, s.scenario, next, s.injections)
    return { options: { ...s.options, [s.scenario]: next }, ...b, t: wasDone ? b.flight.duration : Math.min(s.t, b.flight.duration) }
  }),
  inject: (condition, respond) => {
    const s = get()
    const now = s.flight.samples[Math.min(s.flight.samples.length - 1, Math.floor(s.t * 2))]
    const airborne = now.armed && now.alt > 5 && now.status !== 'Landing' && now.status !== 'Returning'
    const kept = airborne ? s.injections : []
    const t = airborne ? s.t : 60
    const injections = [...kept, { id: `${condition}-${Date.now()}`, condition, t: Math.ceil(t * 2) / 2, respond }]
    set({ injections, upload: null, t, playing: true, ...build(s.flown, s.scenario, s.options[s.scenario], injections) })
    if (!airborne) get().toast('info', 'Clock moved to T+01:00', 'Conditions are simulated in flight, so the demo restarted from mid-mission.')
  },
  clearInjections: () => set((s) => {
    const b = build(s.flown, s.scenario, s.options[s.scenario], [])
    return { injections: [], ...b, t: Math.min(s.t, b.flight.duration) }
  }),
  resetDemo: () => {
    set({
      scenario: 'normal', options: structuredClone(DEFAULT_OPTIONS), injections: [], draft: SAMPLE_MISSION, flown: SAMPLE_MISSION,
      contract: defaultContract('normal'), contractEdited: false, upload: null, t: 0, playing: true, rate: 1, readAt: 0, toasts: [],
      ...build(SAMPLE_MISSION, 'normal', DEFAULT_OPTIONS.normal, []),
    })
    get().toast('info', 'Demo reset', 'Normal flight restarted from pre-flight. Saved missions and component records were kept.')
  },

  setDraft: (draft) => set({ draft }),
  saveDraft: () => {
    const m = { ...get().draft, updatedAt: new Date().toISOString() }
    const saved = [m, ...get().saved.filter((x) => x.id !== m.id)]
    set({ draft: m, saved })
    if (persist(get())) get().toast('good', 'Mission saved', `${m.name}, ${m.waypoints.length} waypoints.`)
    else get().toast('warn', 'Mission kept for this session only', 'The browser blocked local storage. Export the mission to keep it.')
  },
  deleteSaved: (id) => { set((s) => ({ saved: s.saved.filter((m) => m.id !== id) })); persist(get()) },
  flyDraft: () => {
    const s = get()
    set({ flown: s.draft, injections: [], upload: null, t: 0, playing: true, readAt: 0, ...build(s.draft, s.scenario, s.options[s.scenario], []) })
    get().toast('info', 'Simulated flight started', `${s.draft.name}, scenario: ${SCENARIOS[s.scenario].name.toLowerCase()}.`)
  },
  setContract: (contract) => set({ contract, contractEdited: true }),
  resetContract: () => set((s) => ({ contract: defaultContract(s.scenario), contractEdited: false })),
  setUpload: (upload) => set({ upload }),
  upsertComponent: (c) => {
    set((s) => ({ components: s.components.some((x) => x.id === c.id) ? s.components.map((x) => (x.id === c.id ? c : x)) : [...s.components, c] }))
    persist(get())
  },
  removeComponent: (id) => { set((s) => ({ components: s.components.filter((c) => c.id !== id) })); persist(get()) },
  resetComponents: () => { set({ components: DEFAULT_COMPONENTS }); persist(get()) },
  markRead: () => set((s) => ({ readAt: s.t })),
  toast: (severity, title, detail) => set((s) => ({ toasts: [...s.toasts.slice(-2), { id: ++toastId, severity, title, detail }] })),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}))

/** Downloads a file and says so if it could not be saved. */
export async function saveFile(name: string, content: string, type?: string) {
  if (!(await download(name, content, type))) useStore.getState().toast('warn', 'File not saved', `${name} was not saved. Try again, or run the app locally.`)
}
