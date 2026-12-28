import { CircleCheck, CircleDashed, OctagonX, X } from 'lucide-react'
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { VERDICT_LABEL } from '@/lib/format'
import type { Confidence, Severity, Verdict } from '@/types'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const LEVEL_COLOR: Record<Confidence, string> = {
  HIGH: 'var(--color-good)', DEGRADED: 'var(--color-warn)', LOW: 'var(--color-serious)', LOST: 'var(--color-crit)',
}
export const SEVERITY_COLOR: Record<Severity, string> = {
  info: 'var(--color-electric)', good: 'var(--color-good)', warn: 'var(--color-warn)', critical: 'var(--color-crit)',
}
export const VERDICT_COLOR: Record<Verdict, string> = {
  PASSED: 'var(--color-good)', FAILED: 'var(--color-crit)', NOT_VERIFIED: 'var(--color-warn)',
}

const VARIANT = {
  primary: 'bg-electric text-[#03102a] font-bold hover:bg-[#6ba5ff]',
  secondary: 'border border-edge bg-raised text-ink hover:border-electric',
  ghost: 'text-soft hover:bg-raised hover:text-ink',
  danger: 'border border-crit/50 text-crit hover:bg-crit/10',
}
export function Button({ variant = 'secondary', small, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANT; small?: boolean }) {
  return (
    <button type="button" {...p} className={cx(
      'inline-flex items-center justify-center gap-2 rounded-[4px] whitespace-nowrap transition-colors disabled:opacity-45 disabled:pointer-events-none',
      small ? 'px-2.5 py-1 text-xs min-h-7' : 'px-3.5 py-2 text-sm min-h-9', VARIANT[variant], className)} />
  )
}

export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('inline-grid size-8 shrink-0 place-items-center rounded-[4px] text-soft hover:bg-raised hover:text-ink disabled:opacity-35 disabled:pointer-events-none', className)} />
}

export function Panel({ title, aside, children, className, bodyClass }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx('flex min-w-0 flex-col bg-hull', className)}>
      {title && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-3 pb-1.5">
          <h2 className="text-sm font-bold text-ink">{title}</h2>
          {aside && <div className="text-xs text-dim">{aside}</div>}
        </header>
      )}
      <div className={cx('min-h-0 flex-1', bodyClass ?? 'px-4 pb-4')}>{children}</div>
    </section>
  )
}

export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 px-4 pt-6 pb-5 lg:px-6">
      <div className="max-w-[72ch]">
        <h1 className="text-xl font-bold">{title}</h1>
        {children && <p className="mt-1 text-sm text-soft">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function VerdictIcon({ verdict, size = 16 }: { verdict: Verdict; size?: number }) {
  const I = verdict === 'PASSED' ? CircleCheck : verdict === 'FAILED' ? OctagonX : CircleDashed
  return <I size={size} style={{ color: VERDICT_COLOR[verdict] }} className="shrink-0" aria-hidden />
}
export function VerdictTag({ verdict }: { verdict: Verdict }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 text-xs font-bold whitespace-nowrap"
      style={{ color: VERDICT_COLOR[verdict], borderColor: `color-mix(in srgb, ${VERDICT_COLOR[verdict]} 45%, transparent)`, background: `color-mix(in srgb, ${VERDICT_COLOR[verdict]} 10%, transparent)` }}>
      <VerdictIcon verdict={verdict} size={13} />{VERDICT_LABEL[verdict]}
    </span>
  )
}

export function LevelBars({ level, size = 14 }: { level: Confidence | null; size?: number }) {
  const n = level ? { HIGH: 4, DEGRADED: 3, LOW: 2, LOST: 1 }[level] : 0
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0">
      {[0, 1, 2, 3].map((i) => <rect key={i} x={i * 4} y={12 - i * 4} width="3" height={4 + i * 4} rx="0.500" fill={i < n && level ? LEVEL_COLOR[level] : 'var(--color-edge)'} />)}
    </svg>
  )
}
export function LevelTag({ level }: { level: Confidence | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap" style={{ color: level ? LEVEL_COLOR[level] : 'var(--color-dim)' }}>
      <LevelBars level={level} size={12} />{level ?? 'Not recorded'}
    </span>
  )
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span className={cx('inline-block size-2 shrink-0 rounded-full', className)} style={{ background: color }} aria-hidden />
}

/** Marks figures that are examples until checked against the official rulebook. */
export function Illustrative({ children = 'Illustrative' }: { children?: ReactNode }) {
  return <span className="rounded-[3px] border border-dashed border-warn/60 px-1.5 py-px text-2xs whitespace-nowrap text-warn">{children}</span>
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs text-soft">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-dim">{hint}</span>}
    </label>
  )
}

export function Segmented<T extends string | number>({ value, onChange, options, label, small }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; small?: boolean }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-[4px] border border-edge bg-well p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cx('rounded-[3px] whitespace-nowrap', small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm', o.value === value ? 'bg-electric font-bold text-[#03102a]' : 'text-soft hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex items-center gap-2.5 text-left text-sm">
      <span className={cx('relative h-5 w-9 shrink-0 rounded-full border transition-colors', checked ? 'border-electric bg-electric' : 'border-edge bg-well')}>
        <span className={cx('absolute top-0.5 size-3.5 rounded-full transition-[left]', checked ? 'left-[18px] bg-night' : 'left-0.5 bg-dim')} />
      </span>
      <span>{label}</span>
    </button>
  )
}

/** Native dialog: focus trap, Escape and inert background come from the browser. */
export function Dialog({ open, onClose, title, children, footer, side, width = 'max-w-xl' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; side?: boolean; width?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onCancel={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className={cx('border-edge bg-hull p-0 text-ink', side ? 'drawer m-0 ml-auto h-dvh w-full border-l' : 'm-auto w-[calc(100%-2rem)] rounded-md border', width)}>
      {open && (
        <div className={cx('flex flex-col', side ? 'h-full' : 'max-h-[88dvh]')}>
          <header className="flex items-center justify-between gap-4 border-b border-seam px-5 py-3.5">
            <h2 id={id} className="text-lg font-bold">{title}</h2>
            <IconButton label="Close" onClick={onClose}><X size={18} /></IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-seam px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-8">
      <p className="font-bold">{title}</p>
      {children && <p className="max-w-[60ch] text-sm text-soft">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
