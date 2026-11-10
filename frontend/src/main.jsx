import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import 'react-loading-skeleton/dist/skeleton.css'
import App from './App.jsx'

// After a deploy, an open tab still points at old chunk hashes that no longer
// exist. Reload once to pick up the new build; the timestamp guard stops a
// reload loop if the chunk is genuinely broken.
window.addEventListener('vite:preloadError', (e) => {
  let last = 0
  try { last = Number(sessionStorage.getItem('chunk-reload-at')) || 0 } catch {}
  if (Date.now() - last < 10_000) return
  try { sessionStorage.setItem('chunk-reload-at', String(Date.now())) } catch {}
  e.preventDefault()
  window.location.reload()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
