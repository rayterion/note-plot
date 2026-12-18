// Ponto de entrada do app do celular: liga o motor aos adaptadores reais (IndexedDB, fetch, FSRS).

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createUlid } from '../core/ulid'
import { FsrsScheduler } from '../shared/FsrsScheduler'
import { HttpSyncRemote } from '../shared/httpSyncRemote'
import { createEngine } from './engine/engine'
import { IdbMobileStore } from './engine/idbStore'
import { App } from './ui/App'
import './mobile.css'
// Depois do mobile.css: o visual do texto formatado é o mesmo do app do computador.
import '../renderer/src/rich/rich.css'

const engine = createEngine({
  store: new IdbMobileStore(),
  createRemote: (config) => new HttpSyncRemote({ baseUrl: config.serverUrl, token: config.token }),
  scheduler: (settings) => new FsrsScheduler(settings.retention),
  newId: createUlid(),
  now: () => new Date()
})

// Pede ao Safari para não apagar os dados do app quando faltar espaço.
void navigator.storage?.persist?.()

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js')
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App engine={engine} defaultServerUrl={window.location.origin} />
  </StrictMode>
)
