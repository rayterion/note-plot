import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyComfort, loadComfort } from './theme/comfort'
import { createBoardStore } from './store/boardStore'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './styles/index.css'
// Depois das folhas do app: as regras do texto formatado seguem valendo por último, como antes.
import './rich/rich.css'

// Antes da primeira pintura: o brilho certo já na abertura.
applyComfort(loadComfort())

const store = createBoardStore(window.notePlot)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>
)
