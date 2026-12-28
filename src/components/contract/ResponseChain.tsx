import { cx } from '@/components/ui'

export interface ChainStep { label: string; value: string; note?: string; state: 'done' | 'bad' | 'unknown' | 'idle' }
const TONE = { done: 'var(--color-good)', bad: 'var(--color-crit)', unknown: 'var(--color-warn)', idle: 'var(--color-edge)' }

/** Detection, request and observation shown as separate facts joined by a line. */
export function ResponseChain({ steps }: { steps: ChainStep[] }) {
  return (
    <ol className="grid gap-y-4 sm:auto-cols-fr sm:grid-flow-col">
      {steps.map((s, i) => (
        <li key={s.label} className="relative pl-7 sm:pt-7 sm:pr-4 sm:pl-0">
          {i < steps.length - 1 && <span className={cx('absolute top-4 -bottom-4 left-[7px] w-0.5 sm:top-[7px] sm:-right-0 sm:bottom-auto sm:left-4 sm:h-0.5 sm:w-auto', steps[i + 1].state === 'idle' && 'opacity-40')} style={{ background: TONE[steps[i + 1].state] }} />}
          <span className="absolute top-0.5 left-0 size-4 rounded-full border-2 sm:top-0" style={{ borderColor: TONE[s.state], background: s.state === 'done' ? TONE.done : 'var(--color-hull)' }} />
          <p className="text-xs text-dim">{s.label}</p>
          <p className="text-sm font-bold" style={{ color: s.state === 'bad' ? TONE.bad : s.state === 'unknown' ? TONE.unknown : s.state === 'idle' ? 'var(--color-dim)' : undefined }}>{s.value}</p>
          {s.note && <p className="mt-0.5 text-xs text-soft">{s.note}</p>}
        </li>
      ))}
    </ol>
  )
}
