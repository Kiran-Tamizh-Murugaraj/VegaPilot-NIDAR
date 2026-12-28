import { LoaderCircle } from 'lucide-react'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import { Link, Route, Routes } from 'react-router'
import { Shell } from '@/components/layout/Shell'
import { Button, Empty } from '@/components/ui'

const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) =>
  lazy(() => load().then((m) => ({ default: m[key] })))

const CommandCentre = page(() => import('@/pages/CommandCentre'), 'CommandCentre')
const MissionPlanner = page(() => import('@/pages/MissionPlanner'), 'MissionPlanner')
const Navigation = page(() => import('@/pages/Navigation'), 'Navigation')
const Safety = page(() => import('@/pages/Safety'), 'Safety')
const Contract = page(() => import('@/pages/Contract'), 'Contract')
const Replay = page(() => import('@/pages/Replay'), 'Replay')
const Reports = page(() => import('@/pages/Reports'), 'Reports')
const Hardware = page(() => import('@/pages/Hardware'), 'Hardware')
const Demo = page(() => import('@/pages/Demo'), 'Demo')
const Boundary = page(() => import('@/pages/Boundary'), 'Boundary')

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <Empty title="This page stopped working" action={<Button variant="primary" onClick={() => location.reload()}>Reload the page</Button>}>
        {this.state.error.message}. Reloading restarts the simulation. Saved missions and component records are kept.
      </Empty>
    )
  }
}

export function App() {
  return (
    <Shell>
      <ErrorBoundary>
        <Suspense fallback={<div className="flex items-center gap-3 p-8 text-sm text-soft" role="status"><LoaderCircle size={18} className="animate-spin" />Loading page</div>}>
          <Routes>
            <Route path="/" element={<CommandCentre />} />
            <Route path="/planner" element={<MissionPlanner />} />
            <Route path="/navigation" element={<Navigation />} />
            <Route path="/safety" element={<Safety />} />
            <Route path="/contract" element={<Contract />} />
            <Route path="/replay" element={<Replay />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/hardware" element={<Hardware />} />
            <Route path="/demo" element={<Demo />} />
            <Route path="/boundary" element={<Boundary />} />
            <Route path="*" element={<Empty title="Page not found" action={<Link className="text-electric underline" to="/">Open the command centre</Link>}>That address does not match any section.</Empty>} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Shell>
  )
}
