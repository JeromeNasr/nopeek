import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { loadLanguage } from './data/languages.js'
import { getPrefs } from './lib/prefs.js'
import { makeTranslationSafe } from './lib/translationSafe.js'

makeTranslationSafe(Node.prototype)
loadLanguage(getPrefs().language) // before the first page asks for it

// Offline support and instant repeat visits (production only, so development is never served from a cache).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
