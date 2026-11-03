import { useState } from 'react'
import type { UpdateStatus } from '../../../core/update'

interface UpdateBadgeProps {
  status: UpdateStatus
  onInstall: () => void
}

/** Aviso discreto na barra do topo: só aparece quando há algo a dizer sobre a atualização. */
export function UpdateBadge({ status, onInstall }: UpdateBadgeProps): React.JSX.Element | null {
  const [closedError, setClosedError] = useState<string | null>(null)

  switch (status.state) {
    case 'available':
      return (
        <span className="update-badge" role="status">
          Nova versão {status.version}
        </span>
      )
    case 'downloading':
      return (
        <span className="update-badge" role="status">
          Baixando atualização {status.percent}%
        </span>
      )
    case 'ready':
      return (
        <button
          type="button"
          className="update-badge ready"
          title={`Versão ${status.version} baixada. Se preferir, ela é instalada ao fechar o app.`}
          onClick={onInstall}
        >
          Reiniciar e atualizar
        </button>
      )
    case 'error':
      if (closedError === status.message) return null
      return (
        <button
          type="button"
          className="update-badge error"
          title={`Não foi possível atualizar: ${status.message}. O app tenta de novo mais tarde.`}
          onClick={() => setClosedError(status.message)}
        >
          Falha ao atualizar
        </button>
      )
    default:
      return null
  }
}
