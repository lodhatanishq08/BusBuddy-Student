import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AppErrorBoundary } from './components/AppErrorBoundary.jsx'

window.__busbuddyMounted = true

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      registration.update()
    })
  })

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'BUSBUDDY_SW_UPDATED') return
    const reloadKey = `busbuddy.sw-reloaded.${event.data.cacheName}`
    if (sessionStorage.getItem(reloadKey)) return
    sessionStorage.setItem(reloadKey, 'true')
    window.location.reload()
  })
}

if ('serviceWorker' in navigator && import.meta.env.DEV) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => registration.unregister())
  })
}
