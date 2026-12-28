import type { FlightMode, StreamId, Verdict } from '@/types'

/** Mission clock, e.g. T+02:14 */
export function clock(t: number | null | undefined) {
  if (t == null || !Number.isFinite(t)) return 'No record'
  const s = Math.max(0, Math.round(t))
  return `T+${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function duration(s: number) {
  const r = Math.max(0, Math.round(s))
  return r < 60 ? `${r} s` : `${Math.floor(r / 60)} min ${r % 60} s`
}

export function num(v: number | null | undefined, digits = 1) {
  return v == null || !Number.isFinite(v) ? 'n/a' : v.toFixed(digits)
}

export function metres(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`
}

export const MODE_LABEL: Record<FlightMode, string> = {
  STABILISE: 'Stabilise',
  ALT_HOLD: 'Altitude hold',
  POS_HOLD: 'Position hold',
  AUTO: 'Auto mission',
  RTL: 'Return to launch',
  LAND: 'Land',
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  PASSED: 'Passed',
  FAILED: 'Failed',
  NOT_VERIFIED: 'Not verified',
}

export const STREAM_CODE: Record<StreamId, string> = {
  position: 'POS', altitude: 'ALT', mode: 'MOD', battery: 'BAT', navHealth: 'NAV', attitude: 'ATT', events: 'EVT',
}

/** Stable reference to a block of log records, e.g. POS-0148 to 0219 */
export function recordRef(stream: StreamId, iFrom: number, iTo: number) {
  const p = (n: number) => String(n).padStart(4, '0')
  return iFrom === iTo ? `${STREAM_CODE[stream]}-${p(iFrom)}` : `${STREAM_CODE[stream]}-${p(iFrom)} to ${p(iTo)}`
}

interface HostDownloads { save: (file: { filename: string; data: Blob }) => Promise<unknown> }
interface Host { use: (name: 'downloads') => Promise<HostDownloads | null> }
/** Set only when the build is hosted as a sandboxed preview page. Undefined in a normal browser tab. */
export const previewHost = (globalThis as { claude?: Host }).claude

/** Saves a file. Resolves to false when a preview host declines, so the interface never reports a download that did not happen. */
export async function download(filename: string, content: string | Blob, type = 'application/json'): Promise<boolean> {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content
  if (previewHost) {
    try {
      const host = await previewHost.use('downloads')
      if (!host) return false
      await host.save({ filename, data: blob })
      return true
    } catch { return false }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return true
}
