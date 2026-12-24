import './lib/zod-config'
import './lib/route-email-link'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { chunkReload, watchChunkErrors } from './lib/chunk-reload'
import './index.css'
import { installShapes } from './lib/shapes'

installShapes()
watchChunkErrors(chunkReload)

const root = document.getElementById('root')
if (!root) {
  throw new Error('Root element #root not found')
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .catch(() => console.warn('No se pudo activar el modo sin conexión.'))
  })
}
