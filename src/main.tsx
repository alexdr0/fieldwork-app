import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './app'
import { dressing } from './native'
dressing()
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
// Ask the browser not to clear progress when space runs low.
navigator.storage?.persist?.().catch(() => {})
