import { LEVELS, LEVEL_INFO } from '@/engine/confidence'
import { LEVEL_COLOR, LevelBars, cx } from '@/components/ui'
import { duration } from '@/lib/format'
import type { Confidence } from '@/types'

/** Four rungs with a pointer that slides between them when the level changes. */
export function ConfidenceLadder({ level, since, stale, large, hacc }: { level: Confidence; since: number; stale?: boolean; large?: boolean; hacc?: number }) {
  const i = LEVELS.indexOf(level)
  const color = LEVEL_COLOR[level]
  const rung = large ? 62 : 44
  return (
    <div className={cx('flex h-full flex-col', stale && 'opacity-50')}>
      <div key={level} className="level-change flex items-end justify-between gap-3" aria-live="polite">
        <div className="min-w-0">
          <p className={cx('leading-none font-bold', large ? 'text-[3.25rem]' : 'text-3xl')} style={{ color }}>{level}</p>
          <p className="mt-2 text-sm text-soft">{LEVEL_INFO[level].meaning}</p>
        </div>
        <LevelBars level={level} size={large ? 64 : 40} />
      </div>
      <ol className="relative mt-4 border-l-2 border-edge" style={{ height: rung * 4 }}>
        <span className="ping-once absolute -left-[9px] size-4 -translate-y-1/2 rounded-full border-[3px] border-hull transition-[top,background-color] duration-700 ease-out" key={`p${level}`} aria-hidden
          style={{ top: rung * (i + 0.5), background: color, ['--ring' as string]: color }} />
        {LEVELS.map((l) => (
          <li key={l} aria-current={l === level} className={cx('flex flex-col justify-center pl-5 transition-colors duration-500', l === level && 'bg-raised')} style={{ height: rung }}>
            <span className="text-xs font-bold" style={{ color: l === level ? LEVEL_COLOR[l] : 'var(--color-dim)' }}>{l}</span>
            <span className={cx('text-xs leading-snug', l === level ? 'text-ink' : 'text-dim')}>{large ? LEVEL_INFO[l].response : LEVEL_INFO[l].brief}</span>
          </li>
        ))}
      </ol>
      <dl className="mt-auto flex gap-6 pt-3 text-xs text-dim">
        <div>At this level <dd className="inline text-ink tabular-nums">{duration(since)}</dd></div>
        {hacc != null && <div>Uncertainty <dd className="inline text-ink tabular-nums">{hacc.toFixed(1)} m</dd></div>}
      </dl>
    </div>
  )
}
