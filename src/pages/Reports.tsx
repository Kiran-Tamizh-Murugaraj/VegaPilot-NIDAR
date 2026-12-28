import { FileDown, FileJson, LoaderCircle } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ConfidenceRibbon, TimeAxis } from '@/components/instruments/ConfidenceRibbon'
import { Button, Empty, LevelTag, PageHead, Panel, VerdictIcon, VerdictTag } from '@/components/ui'
import { VERDICT_LABEL, clock, download, recordRef } from '@/lib/format'
import { buildReport, type ReportData } from '@/report/build'
import { useVerification } from '@/store/hooks'
import { saveFile, useStore } from '@/store/useStore'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="border-t border-seam px-5 py-5 lg:px-8"><h2 className="mb-3 text-lg font-bold">{title}</h2>{children}</section>
}

export function Reports() {
  const v = useVerification()
  const scenario = useStore((s) => s.scenario)
  const flight = useStore((s) => s.flight)
  const { finish, toast } = useStore.getState()
  const [d, setD] = useState<ReportData | null>(null)
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<{ n: string; name: string; at: Date; verdict: ReportData['verdict'] }[]>([])
  useEffect(() => {
    if (!v.ready) return setD(null)
    let live = true
    void buildReport({ mission: v.mission, log: v.log, results: v.results, scenario, flight }).then((r) => { if (live) setD(r) })
    return () => { live = false }
  }, [v, scenario, flight])

  const pdf = async () => {
    if (!d) return
    setBusy(true)
    try {
      const { renderPdf } = await import('@/report/pdf')
      const fresh = { ...d, ...(await buildReport({ mission: v.mission, log: v.log, results: v.results, scenario, flight })) }
      const saved = await download(`${fresh.number}.pdf`, renderPdf(fresh).output('blob'))
      if (!saved) return toast('warn', 'Report not saved', 'The file was not saved. Try again, or run the app locally.')
      setMade((m) => [{ n: fresh.number, name: fresh.mission.name, at: fresh.created, verdict: fresh.verdict }, ...m].slice(0, 6))
      toast('good', 'Report downloaded', `${fresh.number}.pdf`)
    } catch (e) {
      toast('critical', 'The PDF could not be created', e instanceof Error ? e.message : 'Try again, or export the evidence as JSON.')
    } finally { setBusy(false) }
  }
  const json = () => d && saveFile(`${d.number}.json`, JSON.stringify({
    report: d.number, created: d.created, simulated: d.log.origin === 'simulation', mission: d.mission, outcome: d.verdict.text, counts: d.counts, sha256: d.digest,
    requirements: d.results.map(({ series: _s, ...r }) => ({ ...r, evidence: r.evidence.map((e) => ({ ...e, ref: recordRef(e.stream, e.iFrom, e.iTo) })) })),
    navigation: d.navigation, safety: d.safety, limitations: d.limitations,
  }, null, 2))

  return (
    <>
      <PageHead title="Evidence reports" actions={d && <><Button onClick={json}><FileJson size={15} />Export evidence as JSON</Button><Button variant="primary" disabled={busy} onClick={() => void pdf()}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <FileDown size={15} />}{busy ? 'Creating PDF' : 'Download PDF report'}</Button></>}>
        A report states what was required, what the log shows and what could not be proven.
      </PageHead>
      {!v.ready ? <div className="border-y border-seam"><Panel><Empty title="No completed flight to report on" action={<div className="flex flex-wrap gap-2"><Button variant="primary" onClick={finish}>Finish the simulated flight</Button><Link to="/contract?stage=collect" className="inline-flex items-center rounded-[4px] border border-edge bg-raised px-3.5 text-sm hover:border-electric">Upload a flight log</Link></div>}>Reports need a full log, so that no verdict rests on part of a flight.</Empty></Panel></div>
        : !d ? <p className="flex items-center gap-3 px-6 py-8 text-sm text-soft" role="status"><LoaderCircle size={17} className="animate-spin" />Collecting evidence</p>
          : (
            <div className="console xl:grid-cols-[minmax(0,1fr)_300px]">
              <article className="min-w-0 bg-hull">
                <header className="flex flex-wrap items-start justify-between gap-4 px-5 py-6 lg:px-8">
                  <div><p className="text-sm text-soft">Mission verification report</p><h2 className="text-xl font-bold">{d.mission.name}</h2><p className="mt-1 text-xs break-all text-dim">{d.number}, created {d.created.toLocaleString()}</p></div>
                  {d.log.origin === 'simulation' && <span className="rounded-[3px] border border-warn/70 px-2.5 py-1 text-xs font-bold text-warn">Simulated data</span>}
                </header>
                <Section title="Mission summary">
                  <div className="flex flex-wrap items-center gap-x-8 gap-y-4 border-l-[3px] bg-raised px-5 py-4" style={{ borderColor: { PASSED: 'var(--color-good)', FAILED: 'var(--color-crit)', NOT_VERIFIED: 'var(--color-warn)' }[d.verdict.verdict] }}>
                    <p className="flex flex-1 items-center gap-3 text-xl font-bold whitespace-nowrap"><VerdictIcon verdict={d.verdict.verdict} size={28} />{d.verdict.text}</p>
                    {([['PASSED', d.counts.passed], ['FAILED', d.counts.failed], ['NOT_VERIFIED', d.counts.unverified]] as const).map(([k, n]) => <p key={k} className="text-center"><b className="block text-2xl leading-none">{n}</b><span className="text-xs text-soft">{VERDICT_LABEL[k]}</span></p>)}
                  </div>
                  <p className="mt-4 max-w-[76ch] text-sm text-soft">{d.summary}</p>
                </Section>
                <Section title="Flight metrics"><dl className="grid grid-cols-2 gap-x-8 gap-y-3 md:grid-cols-4">{d.metrics.map(([k, x]) => <div key={k}><dt className="text-xs text-dim">{k}</dt><dd className="text-base font-bold tabular-nums">{x}</dd></div>)}</dl></Section>
                {(['FAILED', 'NOT_VERIFIED', 'PASSED'] as const).map((k) => {
                  const rs = d.results.filter((r) => r.verdict === k)
                  return rs.length === 0 ? null : (
                    <Section key={k} title={`${VERDICT_LABEL[k]} requirements`}>
                      <ul className="divide-y divide-seam">{rs.map((r) => (
                        <li key={r.req.id} className="grid gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[230px_minmax(0,1fr)_auto]">
                          <div><b>{r.req.id} {r.req.name}</b><p className="text-xs text-dim">{r.expected}</p></div>
                          <div><p>{r.actual}</p><p className="text-xs text-soft">{r.reason}</p><p className="mt-1 text-xs text-dim">{r.evidence.slice(0, 3).map((e) => recordRef(e.stream, e.iFrom, e.iTo)).join(', ') || 'No records'}</p></div>
                          <Link className="self-start text-xs whitespace-nowrap text-electric hover:underline" to={`/contract?req=${r.req.id}`}>Open evidence</Link>
                        </li>))}</ul>
                    </Section>)
                })}
                <Section title="Navigation-confidence history">
                  <ConfidenceRibbon samples={d.log.samples} duration={d.log.samples.at(-1)?.t || 1} height={36} /><div className="mt-1.5"><TimeAxis duration={d.log.samples.at(-1)?.t || 1} /></div>
                  {d.navigation.length ? <ul className="mt-3 space-y-1.5 text-sm">{d.navigation.map((n) => <li key={n.t} className="flex flex-wrap items-center gap-x-4 gap-y-1"><span className="w-16 text-xs text-dim tabular-nums">{clock(n.t)}</span><LevelTag level={n.from} /><span className="text-dim">to</span><LevelTag level={n.to} /><span className="text-xs text-soft">{n.note}</span></li>)}</ul> : <p className="mt-3 text-sm text-soft">{d.log.samples.some((s) => s.confidence) ? 'No confidence change was recorded.' : 'Navigation health was not recorded in this log.'}</p>}
                </Section>
                <Section title="Safety events">
                  {d.safety.length ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-xs text-dim"><tr>{['Condition', 'Trigger', 'Detected', 'Requested response', 'Observed', 'Log check'].map((h) => <th key={h} className="py-1.5 pr-4 font-normal">{h}</th>)}</tr></thead><tbody>{d.safety.map((s, i) => <tr key={i} className="border-t border-seam"><td className="py-2 pr-4 font-bold">{s.name}</td><td className="pr-4">{s.trigger}</td><td className="pr-4 tabular-nums">{s.detected}</td><td className="pr-4">{s.requested}</td><td className="pr-4 tabular-nums">{s.observed}</td><td className={s.check.startsWith('Verified') ? 'text-good' : s.check.startsWith('Response') ? 'text-crit' : 'text-warn'}>{s.check}</td></tr>)}</tbody></table></div>
                    : <p className="text-sm text-soft">{d.log.origin === 'upload' ? 'Safety events are not part of the uploaded log format. This does not mean that none occurred.' : 'No safety event was recorded.'}</p>}
                </Section>
                <Section title="Limitations and unverified items"><ul className="max-w-[80ch] list-disc space-y-1.5 pl-5 text-sm text-soft">{d.limitations.map((l) => <li key={l}>{l}</li>)}</ul></Section>
              </article>
              <aside className="stack">
                <Panel title="Log integrity"><p className="text-xs text-soft">SHA-256 of the records used. The same log always gives the same digest.</p><p className="mt-2 font-mono text-xs leading-relaxed break-all">{d.digest}</p></Panel>
                <Panel title="Downloaded this session">{made.length === 0 ? <p className="text-sm text-soft">PDF reports you create are listed here.</p> : <ul className="space-y-3">{made.map((m) => <li key={m.n + +m.at} className="text-xs"><p className="break-all">{m.n}</p><p className="my-1 text-dim">{m.name}, {m.at.toLocaleTimeString()}</p><VerdictTag verdict={m.verdict.verdict} /></li>)}</ul>}</Panel>
              </aside>
            </div>)}
    </>
  )
}
