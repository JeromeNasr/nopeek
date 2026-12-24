import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Offline support and instant repeat visits (production only, so development is never served from a cache).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
window.addEventListener('load', () => {
  setTimeout(() => { try { sessionStorage.removeItem('touchtype.reloadedForUpdate') } catch { /* ignore */ } }, 10000)
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)