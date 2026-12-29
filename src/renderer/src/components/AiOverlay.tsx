import { Crosshair } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AiStatus } from '../../../core/aiBridge'
import { aiTheme } from './aiTheme'

/** Igual à duração de `.ai-overlay.leaving` em styles/overlays.css. */
export const AI_EXIT_MS = 450

const SAFE_ID = /^[A-Za-z0-9_-]+$/

type ActiveStatus = Extract<AiStatus, { state: 'active' }>

interface AiOverlayProps {
  status: AiStatus
  /** Notas que a IA acabou de mexer: acendem um instante, onde quer que estejam. */
  touched: string[]
  onStop: () => void
  /** A câmera está acompanhando a IA. */
  following: boolean
  onToggleFollow: () => void
}

/** Os cartões são desenhados pelo canvas; uma regra por id evita repassar isso por todos os nós. */
function touchedCss(ids: string[], color: string): string {
  const selectors = ids
    .filter((id) => SAFE_ID.test(id))
    .map((id) => `[data-note-id="${id}"] .note-card`)
  if (selectors.length === 0) return ''
  return `${selectors.join(',')}{--ai-1:${color};animation:ai-touch 2.4s ease-out}`
}

const actionsLabel = (n: number) => (n === 1 ? '1 ação' : `${n} ações`)

/** Brilho nas bordas da janela e o aviso: o usuário sempre sabe que uma IA está mexendo na pasta. */
export function AiOverlay({
  status,
  touched,
  onStop,
  following,
  onToggleFollow
}: AiOverlayProps): React.JSX.Element | null {
  const active = status.state === 'active' ? status : null
  // Guarda a última sessão para a saída suave: sem ela, o brilho sumiria sem as cores.
  const [shown, setShown] = useState<ActiveStatus | null>(active)
  if (active && active !== shown) setShown(active)

  useEffect(() => {
    if (active) return
    const timer = setTimeout(() => setShown(null), AI_EXIT_MS)
    return () => clearTimeout(timer)
  }, [active])

  if (!shown) return null
  const theme = aiTheme(shown.agent)
  const [c1, c2, c3] = theme.colors
  const style = { '--ai-1': c1, '--ai-2': c2, '--ai-3': c3 } as React.CSSProperties
  const css = touchedCss(touched, c1)

  return (
    <div
      className={active ? 'ai-overlay' : 'ai-overlay leaving'}
      data-testid="ai-overlay"
      data-agent={theme.id}
      style={style}
    >
      {css && <style>{css}</style>}
      <div className="ai-halo" />
      <span className="ai-corner top left" />
      <span className="ai-corner top right" />
      <span className="ai-corner bottom left" />
      <span className="ai-corner bottom right" />
      <div className="ai-rim">
        <div className="ai-rim-spin" />
      </div>
      {active && (
        <div className="ai-sign">
          <div className="ai-sign-info" role="status">
            <span className="ai-orb" aria-hidden="true" />
            <span className="ai-sign-mode">Modo IA</span>
            <span className="ai-sign-agent">{active.agent}</span>
            {active.task && (
              <span className="ai-sign-task" title={active.task}>
                {active.task}
              </span>
            )}
            {active.actions > 0 && (
              <span className="ai-sign-count">{actionsLabel(active.actions)}</span>
            )}
          </div>
          <button
            type="button"
            className="ai-sign-follow"
            aria-label="Seguir a IA"
            aria-pressed={following}
            title={following ? 'Seguindo a IA. Clique para parar.' : 'Clique para seguir a IA.'}
            onClick={onToggleFollow}
          >
            <Crosshair size={14} aria-hidden="true" />
          </button>
          <button type="button" title="Tira a IA da pasta e volta ao normal" onClick={onStop}>
            Encerrar
          </button>
        </div>
      )}
    </div>
  )
}
