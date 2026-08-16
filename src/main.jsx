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
  let updatePromptShown = false
  let refreshingForUpdate = false

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      registration.update()
      watchForServiceWorkerUpdate(registration)
    })
  })

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshingForUpdate) return
    window.location.reload()
  })

  function watchForServiceWorkerUpdate(registration) {
    if (registration.waiting) {
      showUpdatePrompt(registration.waiting)
    }

    registration.addEventListener('updatefound', () => {
      const newWorker = registration.installing
      if (!newWorker) return

      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdatePrompt(newWorker)
        }
      })
    })
  }

  function showUpdatePrompt(waitingWorker) {
    if (updatePromptShown) return
    updatePromptShown = true

    const prompt = document.createElement('div')
    prompt.className = 'app-update-toast'
    prompt.setAttribute('role', 'status')
    prompt.innerHTML = `
      <span>New version available</span>
      <button type="button">Update</button>
    `

    prompt.querySelector('button').addEventListener('click', () => {
      refreshingForUpdate = true
      waitingWorker.postMessage({ type: 'SKIP_WAITING' })
      prompt.querySelector('button').disabled = true
      prompt.querySelector('button').textContent = 'Updating...'
    })

    document.body.appendChild(prompt)
  }
}

if ('serviceWorker' in navigator && import.meta.env.DEV) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => registration.unregister())
  })
}
