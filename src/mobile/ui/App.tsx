import { useCallback, useEffect, useState } from 'react'
import { describeError, type Engine } from '../engine/engine'
import type { MobileConfig } from '../engine/store'
import { DecksScreen } from './DecksScreen'
import { explainError } from './messages'
import { ReviewScreen } from './ReviewScreen'
import { SettingsScreen } from './SettingsScreen'
import { SetupScreen } from './SetupScreen'
import { useEngineStatus } from './useEngine'

type Screen =
  | { name: 'decks' }
  | { name: 'review'; blockIds?: string[] }
  | { name: 'settings' }
  | { name: 'edit' }

/** De quanto em quanto tempo sincroniza sozinho enquanto o app está na tela. */
const AUTO_SYNC_MS = 5 * 60_000

interface AppProps {
  engine: Engine
  /** Endereço sugerido na conexão: o próprio servidor que entregou esta página. */
  defaultServerUrl: string
  /** Desligue nos testes para controlar quando sincroniza. */
  autoSync?: boolean
}

export function App({ engine, defaultServerUrl, autoSync = true }: AppProps): React.JSX.Element {
  const status = useEngineStatus(engine)
  const [ready, setReady] = useState(false)
  const [screen, setScreen] = useState<Screen>({ name: 'decks' })

  const sync = useCallback(() => void engine.sync(), [engine])

  useEffect(() => {
    let alive = true
    void engine.start().then(async () => {
      if (!alive) return
      setReady(true)
      if (autoSync && engine.status().configured) void engine.sync()
    })
    return () => {
      alive = false
    }
  }, [engine, autoSync])

  // Voltar para o app, ficar online de novo e o relógio: três motivos para sincronizar.
  useEffect(() => {
    if (!autoSync || !ready) return
    const run = () => {
      if (engine.status().configured) void engine.sync()
    }
    const onVisible = () => document.visibilityState === 'visible' && run()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', run)
    const timer = window.setInterval(onVisible, AUTO_SYNC_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', run)
      window.clearInterval(timer)
    }
  }, [engine, autoSync, ready])

  /** Confere antes de guardar: uma conexão que não funciona nunca substitui a que funciona. */
  async function connect(next: MobileConfig): Promise<void> {
    try {
      await engine.verify(next)
    } catch (error) {
      throw new Error(
        error instanceof Error && !('kind' in error)
          ? error.message
          : explainError(describeError(error))
      )
    }
    await engine.configure(next)
    void engine.sync()
    setScreen({ name: 'decks' })
  }

  if (!ready) return <main className="screen loading">Carregando…</main>

  if (!status.configured) {
    return <SetupScreen defaultServerUrl={defaultServerUrl} onConnect={connect} />
  }

  if (screen.name === 'edit') {
    return (
      <SetupScreen
        defaultServerUrl={engine.serverUrl() ?? defaultServerUrl}
        onConnect={async (next) => {
          await connect(next)
          setScreen({ name: 'settings' })
        }}
        onCancel={() => setScreen({ name: 'settings' })}
      />
    )
  }

  if (screen.name === 'settings') {
    return (
      <SettingsScreen
        serverUrl={engine.serverUrl()}
        status={status}
        onSync={sync}
        onEdit={() => setScreen({ name: 'edit' })}
        onDisconnect={() => {
          void engine.configure(null)
          setScreen({ name: 'decks' })
        }}
        onBack={() => setScreen({ name: 'decks' })}
      />
    )
  }

  if (screen.name === 'review') {
    return (
      <ReviewScreen
        engine={engine}
        blockIds={screen.blockIds}
        onExit={() => {
          setScreen({ name: 'decks' })
          if (autoSync) sync()
        }}
      />
    )
  }

  return (
    <DecksScreen
      engine={engine}
      status={status}
      onStudy={(blockIds) => setScreen({ name: 'review', blockIds })}
      onSync={sync}
      onSettings={() => setScreen({ name: 'settings' })}
    />
  )
}
