import { useEffect, useState } from 'react'
import type { AppInfo } from '../../shared/ipc'
import { Canvas } from './canvas/Canvas'

export function App(): React.JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void window.notePlot.getAppInfo().then(setInfo)
  }, [])

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Note Plot</span>
        {info && (
          <span className="app-info" data-testid="app-info">
            v{info.version} · {info.platform}
          </span>
        )}
      </header>
      <main className="canvas-area">
        <Canvas nodes={[]} edges={[]} />
      </main>
    </div>
  )
}
