import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '@/globals.css'
import { App } from '@/App'
import { isTauriDesktop } from '@/lib/platform'

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  !isTauriDesktop()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore service worker registration failures in restricted webviews
    })
  })
}

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
