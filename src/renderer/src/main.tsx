import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createBoardStore } from './store/boardStore'
import './styles.css'
// Depois do styles.css: as regras do texto formatado seguem valendo por último, como antes.
import './rich/rich.css'

const store = createBoardStore(window.notePlot)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>
)
