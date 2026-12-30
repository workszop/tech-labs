import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { flushState, getState, init } from './store'
import { ErrorBoundary } from './ui/ErrorBoundary'
import './edulab.css'
import './styles.css'
import '../../../packages/web-core/painted.css'

void init()
createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)

// Changes are written with a short delay: do not lose the last ones when the page goes away.
window.addEventListener('pagehide', () => void flushState())
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flushState() })

// Reveal after the brand fonts load (boot gate in index.html), so the page never flashes fallback fonts.
const BRAND_FONTS = ['400 1em Grandstander', '700 1em Grandstander', '400 1em "Nunito"', '600 1em "Nunito"', '400 1em "Roboto Mono"']
void Promise.race([
  Promise.all(BRAND_FONTS.map((f) => document.fonts.load(f).catch(() => null))),
  new Promise((r) => setTimeout(r, 1500)),
]).then(() => document.documentElement.classList.add('app-ready'))

// Read-only hook for the end-to-end check (scripts/e2e.mjs) and for curious students in the console.
;(window as unknown as { __visionLab: unknown }).__visionLab = { getState }
