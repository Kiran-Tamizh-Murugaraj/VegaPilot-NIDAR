import '@fontsource/b612/latin-400.css'
import '@fontsource/b612/latin-700.css'
import '@fontsource/b612-mono/latin-400.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, MemoryRouter } from 'react-router'
import { App } from './App'
import { previewHost } from './lib/format'
import 'leaflet/dist/leaflet.css'
import './index.css'

// A preview host owns the page address, so routes stay in memory there.
const Router = previewHost ? MemoryRouter : HashRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router><App /></Router>
  </StrictMode>,
)
