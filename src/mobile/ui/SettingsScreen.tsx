import { ArrowLeft } from 'lucide-react'
import type { EngineStatus } from '../engine/engine'
import { explainError, plural } from './messages'

interface SettingsScreenProps {
  serverUrl: string | null
  status: EngineStatus
  onSync: () => void
  onEdit: () => void
  onDisconnect: () => void
  onBack: () => void
}

export function SettingsScreen({
  serverUrl,
  status,
  onSync,
  onEdit,
  onDisconnect,
  onBack
}: SettingsScreenProps): React.JSX.Element {
  function disconnect() {
    const warning =
      status.pending > 0
        ? `Há ${plural(status.pending, 'resposta', 'respostas')} ainda não enviada${status.pending === 1 ? '' : 's'}. Se desconectar agora, elas se perdem. Desconectar mesmo assim?`
        : 'Desconectar apaga os cards deste aparelho. Eles voltam ao conectar de novo. Continuar?'
    if (window.confirm(warning)) onDisconnect()
  }

  return (
    <main className="screen settings">
      <header className="bar">
        <button type="button" className="icon" aria-label="Voltar" onClick={onBack}>
          <ArrowLeft size={22} aria-hidden />
        </button>
        <h1>Ajustes</h1>
      </header>

      <section>
        <h2>Servidor</h2>
        <p className="server">{serverUrl}</p>
        {status.lastSyncAt && (
          <p>
            Última sincronização:{' '}
            {new Date(status.lastSyncAt).toLocaleString('pt-BR', {
              dateStyle: 'short',
              timeStyle: 'short'
            })}
          </p>
        )}
        {status.pending > 0 && (
          <p>
            {plural(status.pending, 'resposta ainda não enviada', 'respostas ainda não enviadas')}
          </p>
        )}
        {status.lastError && (
          <p className="problem" role="alert">
            {explainError(status.lastError)}
          </p>
        )}
      </section>

      <button type="button" className="primary" disabled={status.syncing} onClick={onSync}>
        {status.syncing ? 'Sincronizando…' : 'Sincronizar agora'}
      </button>
      <button type="button" className="plain" onClick={onEdit}>
        Editar conexão
      </button>
      <button type="button" className="danger" onClick={disconnect}>
        Desconectar
      </button>
    </main>
  )
}
