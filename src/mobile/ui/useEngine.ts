import { useEffect, useReducer } from 'react'
import type { Engine, EngineStatus } from '../engine/engine'

/** O estado do motor, e a tela se refaz quando ele muda (responder, sincronizar, conectar). */
export function useEngineStatus(engine: Engine): EngineStatus {
  const [, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => engine.subscribe(bump), [engine])
  return engine.status()
}
