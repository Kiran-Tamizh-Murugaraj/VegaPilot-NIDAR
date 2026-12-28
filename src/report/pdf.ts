import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { VERDICT_LABEL, clock, recordRef } from '@/lib/format'
import { toLocal } from '@/lib/geo'
import type { Confidence, Verdict } from '@/types'
import type { ReportData } from './build'

type RGB = [number, number, number]
const NAVY: RGB = [11, 30, 61], BLUE: RGB = [36, 99, 190], INK: RGB = [24, 32, 46], MUTE: RGB = [92, 104, 124], RULE: RGB = [208, 216, 228], TINT: RGB = [240, 244, 250]
const VC: Record<Verdict, RGB> = { PASSED: [20, 122, 70], FAILED: [184, 32, 42], NOT_VERIFIED: [150, 96, 0] }
const LC: Record<Confidence, RGB> = { HIGH: [40, 160, 96], DEGRADED: [226, 164, 30], LOW: [226, 106, 40], LOST: [200, 40, 50] }
const LH: Record<Confidence, number> = { HIGH: 1, DEGRADED: 0.7, LOW: 0.42, LOST: 0.18 }

/** Standard PDF fonts cover WinAnsi only, so map anything outside it. */
const safe = (s: string) => s.replace(/≤/g, 'up to ').replace(/≥/g, 'at least ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2212/g, '-').replace(/[^\x20-\x7e\xa0-\xff\u2013\n]/g, '?')

export function renderPdf(d: ReportData): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = 210, M = 16, CW = W - M * 2, BOTTOM = 277
  let y = 0
  const font = (size: number, bold = false, color: RGB = INK) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color) }
  const text = (s: string, x: number, width = CW, lh = 4.6) => {
    for (const l of doc.splitTextToSize(safe(s), width) as string[]) { room(lh); doc.text(l, x, y); y += lh }
  }
  const room = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 26 } }
  const heading = (s: string, need = 30) => { room(need); y += 5; font(12.5, true, NAVY); doc.text(safe(s), M, y); y += 2; doc.setDrawColor(...BLUE); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 6 }
  const table = (opts: Parameters<typeof autoTable>[1]) => {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: 26, bottom: 22 }, theme: 'plain',
      styles: { font: 'helvetica', fontSize: 8, textColor: INK, cellPadding: { top: 1.7, bottom: 1.7, left: 1.8, right: 1.8 }, lineColor: RULE, lineWidth: { bottom: 0.2 }, overflow: 'linebreak' },
      headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' }, ...opts,
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4
  }

  // Cover band
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 46, 'F')
  const mark = (x: number, top: number, k: number) => {
    doc.setLineCap('round'); doc.setLineJoin('round')
    doc.setDrawColor(74, 144, 255); doc.setLineWidth(1.3 * k); doc.lines([[6 * k, 10.5 * k], [6 * k, -10.5 * k]], x, top)
    doc.setDrawColor(53, 208, 230); doc.setLineWidth(0.9 * k); doc.lines([[2.7 * k, 4.7 * k], [2.7 * k, -4.7 * k]], x + 3.3 * k, top + 0.3)
  }
  mark(M, 13, 1)
  font(20, true, [255, 255, 255]); doc.text('VEGAPilot', M + 17, 21)
  font(9, false, [178, 196, 224]); doc.text('Every mission has a contract. Every result has evidence.', M + 17, 26.5)
  font(13, true, [255, 255, 255]); doc.text('Mission verification report', M, 39)
  font(8.5, false, [178, 196, 224]); doc.text(d.number, W - M, 39, { align: 'right' })
  if (d.log.origin === 'simulation') {
    doc.setDrawColor(242, 182, 50); doc.setLineWidth(0.5); doc.roundedRect(W - M - 38, 12, 38, 9, 1, 1)
    font(9.5, true, [242, 182, 50]); doc.text('Simulated data', W - M - 19, 17.9, { align: 'center' })
  }
  y = 54

  // Identification
  table({
    body: [
      ['Mission', `${d.mission.name} (${d.mission.id})`, 'Report created', d.created.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })],
      ['Vehicle', 'VEGAPilot-01, ARIES v3 / VEGA (proposed)', 'Flight log', `${d.log.label}, ${d.log.samples.length} records`],
      ['Team', 'Team Quantix, Sri Manakula Vinayagar Engineering College', 'Scenario', d.scenario],
    ].map((r) => r.map(safe)),
    columnStyles: { 0: { textColor: MUTE, cellWidth: 20 }, 1: { cellWidth: 74 }, 2: { textColor: MUTE, cellWidth: 28 } },
  })

  // Executive summary
  heading('Executive summary', 50)
  const c = VC[d.verdict.verdict]
  doc.setFillColor(...TINT); doc.rect(M, y - 2, CW, 21, 'F'); doc.setFillColor(...c); doc.rect(M, y - 2, 1.6, 21, 'F')
  font(15, true, c); doc.text(d.verdict.text, M + 7, y + 6)
  font(8.5, false, MUTE); doc.text('Overall result', M + 7, y + 12.5)
  ;([['PASSED', d.counts.passed], ['FAILED', d.counts.failed], ['NOT_VERIFIED', d.counts.unverified]] as const).forEach(([v, n], i) => {
    const x = M + 108 + i * 25
    font(18, true, VC[v]); doc.text(String(n), x, y + 7, { align: 'center' }); font(8, false, INK); doc.text(VERDICT_LABEL[v], x, y + 13, { align: 'center' })
  })
  y += 26
  font(9.5); text(d.summary, M, CW, 4.9)

  // Verification table
  heading('Verification table', 40)
  table({
    head: [['ID', 'Requirement', 'Expected', 'Actual', 'Tolerance', 'Time', 'Result']],
    body: d.results.map((r) => [r.req.id, r.req.name, r.expected, r.actual, r.toleranceText, r.at == null ? 'None' : clock(r.at), VERDICT_LABEL[r.verdict]].map(safe)),
    columnStyles: { 0: { cellWidth: 11 }, 1: { cellWidth: 34, fontStyle: 'bold' }, 4: { cellWidth: 23 }, 5: { cellWidth: 16 }, 6: { cellWidth: 20, fontStyle: 'bold' } },
    didParseCell: (h) => { if (h.section === 'body' && h.column.index === 6) h.cell.styles.textColor = VC[d.results[h.row.index].verdict] },
  })

  // Flight record
  heading('Flight record', 92)
  const top = y, mapW = 78, mapH = 62
  doc.setFillColor(...TINT); doc.rect(M, top, mapW, mapH, 'F')
  const pts = [d.mission.launch, ...d.mission.waypoints].map((p) => toLocal(d.mission.launch, p))
  const path = d.log.samples.map((s) => (s.lat == null || s.lon == null ? null : { ...toLocal(d.mission.launch, { lat: s.lat, lon: s.lon }), level: s.confidence }))
  const all = [...pts, ...path.filter((p) => p != null)]
  const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x)), y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y))
  const k = Math.min((mapW - 14) / Math.max(20, x1 - x0), (mapH - 14) / Math.max(20, y1 - y0))
  const px = (p: { x: number; y: number }) => [M + mapW / 2 + (p.x - (x0 + x1) / 2) * k, top + mapH / 2 - (p.y - (y0 + y1) / 2) * k] as const
  doc.setLineWidth(0.2); doc.setDrawColor(...MUTE); doc.setLineDashPattern([1, 1], 0)
  const loop = pts.length > 1 ? [...pts, pts[0]] : pts
  loop.slice(1).forEach((p, i) => doc.line(...px(loop[i]), ...px(p)))
  doc.setLineDashPattern([], 0); doc.setLineWidth(0.7)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    if (!a || !b) continue
    doc.setDrawColor(...(b.level ? LC[b.level] : MUTE)); doc.line(...px(a), ...px(b))
  }
  pts.forEach((p, i) => {
    const [a, b] = px(p)
    doc.setFillColor(...NAVY); doc.circle(a, b, 2.1, 'F'); font(6.5, true, [255, 255, 255]); doc.text(i ? String(i) : 'H', a, b + 0.8, { align: 'center' })
  })
  autoTable(doc, {
    startY: top, margin: { left: M + mapW + 6, right: M }, theme: 'plain', body: d.metrics.map((r) => r.map(safe)),
    styles: { font: 'helvetica', fontSize: 8.5, textColor: INK, cellPadding: { top: 1.95, bottom: 1.95, left: 1, right: 1 }, lineColor: RULE, lineWidth: { bottom: 0.2 } }, columnStyles: { 0: { textColor: MUTE }, 1: { fontStyle: 'bold', halign: 'right' } },
  })
  y = top + mapH + 4
  font(7.5, false, MUTE); doc.text('Recorded path coloured by navigation confidence, over the planned route (dashed). H marks the launch point.', M, y); y += 5

  // Confidence ribbon
  heading('Navigation-confidence history', 40)
  const end = d.log.samples.at(-1)?.t || 1, rh = 11
  doc.setFillColor(...TINT); doc.rect(M, y, CW, rh, 'F')
  for (let i = 1; i < d.log.samples.length; i++) {
    const a = d.log.samples[i - 1], b = d.log.samples[i]
    if (!a.confidence) continue
    const h = rh * LH[a.confidence]
    doc.setFillColor(...LC[a.confidence]); doc.rect(M + (a.t / end) * CW, y + rh - h, ((b.t - a.t) / end) * CW + 0.05, h, 'F')
  }
  y += rh + 3.5; font(7.5, false, MUTE); doc.text('T+00:00', M, y); doc.text(clock(end), W - M, y, { align: 'right' })
  doc.text('Bar height and colour show the level: HIGH, DEGRADED, LOW, LOST. Blank means not recorded.', W / 2, y, { align: 'center' }); y += 4
  if (d.navigation.length) table({ head: [['Time', 'Previous', 'New', 'Indicators']], body: d.navigation.map((n) => [clock(n.t), n.from, n.to, safe(n.note)]) })
  else { font(9); y += 2; text(d.log.samples.some((s) => s.confidence) ? 'No confidence change was recorded.' : 'Navigation health was not recorded in this log.', M) }

  // Safety
  heading('Safety events', 28)
  if (d.safety.length) table({ head: [['Condition', 'Trigger', 'Detected', 'Requested response', 'Observed', 'Log check']], body: d.safety.map((s) => [s.name, s.trigger, s.detected, s.requested, s.observed, s.check].map(safe)) })
  else { font(9); text(d.log.origin === 'upload' ? 'Safety events are not part of the uploaded log format, so none are listed. This does not mean that none occurred.' : 'No safety event was recorded.', M) }

  // Evidence details
  heading('Evidence details', 36)
  for (const r of d.results) {
    room(30)
    font(9.5, true); doc.text(safe(`${r.req.id}  ${r.req.name}`), M, y); font(9, true, VC[r.verdict]); doc.text(VERDICT_LABEL[r.verdict], W - M, y, { align: 'right' }); y += 4.8
    font(8.5); text(r.reason, M, CW, 4.2)
    font(8, false, MUTE); text(`Method: ${r.method}. Source: ${r.source}.`, M, CW, 4)
    if (r.evidence.length) table({
      body: r.evidence.slice(0, 6).map((e) => [recordRef(e.stream, e.iFrom, e.iTo), `${clock(e.from)} to ${clock(e.to)}`, { supports: 'Supports', contradicts: 'Contradicts', missing: 'Missing or untrusted' }[e.kind], e.note].map(safe)),
      styles: { font: 'helvetica', fontSize: 7.5, textColor: INK, cellPadding: 1.1, lineColor: RULE, lineWidth: { bottom: 0.15 } }, columnStyles: { 0: { cellWidth: 38 }, 1: { cellWidth: 38 }, 2: { cellWidth: 34 } },
    })
    y += 3
  }

  // Limitations
  heading('Limitations and unverified items', 30)
  for (const l of d.limitations) { room(9); font(9); doc.setFillColor(...BLUE); doc.circle(M + 1.2, y - 1.1, 0.65, 'F'); text(l, M + 5, CW - 5, 4.4); y += 1.2 }
  heading('Log integrity', 24)
  font(8.5); text('SHA-256 of the log records used for this report. Re-running verification on the same records gives the same digest.', M, CW, 4.2)
  doc.setFont('courier', 'normal'); doc.setFontSize(8); room(5); doc.text(safe(d.digest), M, y + 1); y += 6

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    if (i > 1) { mark(M, 11, 0.45); font(8.5, true, NAVY); doc.text('VEGAPilot mission verification report', M + 9, 14.6); font(8, false, MUTE); doc.text(d.number, W - M, 14.6, { align: 'right' }); doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(M, 18.5, W - M, 18.5) }
    doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(M, 283, W - M, 283)
    font(7.5, d.log.origin === 'simulation', d.log.origin === 'simulation' ? VC.NOT_VERIFIED : MUTE)
    doc.text(d.log.origin === 'simulation' ? 'Simulated data. Not evidence of real flight performance.' : 'Generated from an uploaded log.', M, 288)
    font(7.5, false, MUTE); doc.text(`Page ${i} of ${pages}`, W - M, 288, { align: 'right' })
  }
  doc.setProperties({ title: `VEGAPilot verification report ${d.number}`, subject: d.mission.name, creator: 'VEGAPilot' })
  return doc
}
