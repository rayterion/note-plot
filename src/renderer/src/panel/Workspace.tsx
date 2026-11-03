// Canvas | divisória | painel. A largura do painel fica guardada nesta máquina (localStorage).

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DEFAULT_PANEL_WIDTH, clampPanelWidth, toggleHalf } from './layout'

const WIDTH_KEY = 'note-plot:panel-width'

function loadWidth(): number {
  try {
    const saved = Number(localStorage.getItem(WIDTH_KEY))
    return Number.isFinite(saved) && saved > 0 ? saved : DEFAULT_PANEL_WIDTH
  } catch {
    return DEFAULT_PANEL_WIDTH
  }
}

interface WorkspaceProps {
  canvas: React.ReactNode
  panel: React.ReactNode | null
  maximized: boolean
}

export function Workspace({ canvas, panel, maximized }: WorkspaceProps): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(loadWidth)
  const [previous, setPrevious] = useState(width)
  const [total, setTotal] = useState(() => window.innerWidth)

  useLayoutEffect(() => {
    const el = root.current!
    setTotal(el.getBoundingClientRect().width)
    const observer = new ResizeObserver(([entry]) => entry && setTotal(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(width))
    } catch {
      // Sem armazenamento: a largura vale só para esta sessão.
    }
  }, [width])

  function startDrag(e: React.PointerEvent) {
    e.preventDefault()
    const move = (ev: PointerEvent) => {
      const rect = root.current!.getBoundingClientRect()
      setWidth(clampPanelWidth(rect.right - ev.clientX, rect.width))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('resizing')
    }
    document.body.classList.add('resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const panelWidth = clampPanelWidth(width, total)

  return (
    <div className={maximized && panel ? 'workspace maximized' : 'workspace'} ref={root}>
      <div className="workspace-canvas">{canvas}</div>
      {panel && (
        <>
          <div
            className="workspace-divider"
            role="separator"
            aria-orientation="vertical"
            aria-valuenow={panelWidth}
            data-testid="panel-divider"
            title="Arraste para mudar a largura · duplo clique: metade"
            onPointerDown={startDrag}
            onDoubleClick={() => {
              const next = toggleHalf(panelWidth, total, previous)
              setWidth(next.width)
              setPrevious(next.previous)
            }}
          />
          <div className="workspace-panel" style={maximized ? undefined : { width: panelWidth }}>
            {panel}
          </div>
        </>
      )}
    </div>
  )
}
