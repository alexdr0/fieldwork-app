import { createRoot } from 'react-dom/client'
import './style.css'
import { App } from './app'
import { collect } from './carry'
import { Gate, open } from './gate'
import { dressing } from './native'
dressing()
const root = createRoot(document.getElementById('root')!)
if (open()) collect().finally(() => root.render(<App />))
else root.render(<Gate />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
// Ask the browser not to clear progress when space runs low.
navigator.storage?.persist?.().catch(() => {})
