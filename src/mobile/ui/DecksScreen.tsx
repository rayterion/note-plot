import { RefreshCw, Settings } from 'lucide-react'
import type { Engine, EngineStatus } from '../engine/engine'
import { explainError, plural } from './messages'

interface DecksScreenProps {
  engine: Engine
  status: EngineStatus
  /** undefined = tudo. */
  onStudy: (blockIds?: string[]) => void
  onSync: () => void
  onSettings: () => void
}

function when(iso: string | null): string {
  return iso
    ? `Atualizado ${new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
    : ''
}

export function DecksScreen({
  engine,
  status,
  onStudy,
  onSync,
  onSettings
}: DecksScreenProps): React.JSX.Element {
  const { total, sections } = engine.decks()

  return (
    <main className="screen decks">
      <header className="bar">
        <h1>Estudar</h1>
        <button
          type="button"
          className={`icon${status.syncing ? ' spinning' : ''}`}
          aria-label="Sincronizar"
          disabled={status.syncing}
          onClick={onSync}
        >
          <RefreshCw size={22} aria-hidden />
        </button>
        <button type="button" className="icon" aria-label="Ajustes" onClick={onSettings}>
          <Settings size={22} aria-hidden />
        </button>
      </header>

      {status.lastError && (
        <p className="problem" role="alert">
          {explainError(status.lastError)}
        </p>
      )}

      {!status.hasDeck ? (
        <p className="empty">
          {status.waitingForDeck
            ? 'O computador ainda não enviou os cards. Abra o Note Plot nele e ligue a sincronização.'
            : 'Toque em sincronizar para baixar os cards.'}
        </p>
      ) : total === 0 ? (
        <p className="empty">Tudo em dia! Volte mais tarde.</p>
      ) : (
        <button type="button" className="primary big" onClick={() => onStudy(undefined)}>
          Estudar tudo ({total})
        </button>
      )}

      {status.hasDeck && (
        <ul className="deck-list">
          {sections.map((deck) => (
            <li key={deck.id}>
              <button
                type="button"
                className="deck"
                disabled={deck.due === 0}
                onClick={() => onStudy([deck.id])}
              >
                <span>{deck.name}</span>
                <span className="count">{deck.due}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <footer className="status">
        {status.pending > 0 && <p>{plural(status.pending, 'resposta', 'respostas')} para enviar</p>}
        <p>{when(status.lastSyncAt)}</p>
      </footer>
    </main>
  )
}
