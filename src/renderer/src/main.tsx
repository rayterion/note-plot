import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createBoardStore } from './store/boardStore'
import './styles.css'

const store = createBoardStore(window.notePlot)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>
)
