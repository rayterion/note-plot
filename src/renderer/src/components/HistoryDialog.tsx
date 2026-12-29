// Histórico de versões de uma nota: lista à esquerda, texto da versão à direita, e "Restaurar".

import { useEffect } from 'react'
import type { HistoryState } from '../store/extras'
import { wordsLabel } from '../style'
import { useDialogFocus } from './useDialogFocus'

interface HistoryDialogProps {
  history: HistoryState
  title: string
  /** Agora, para dizer "há 3 dias"; injetado para os testes. */
  now?: Date
  onPick: (versionId: string) => void
  onRestore: () => void
  onClose: () => void
}

const pad = (n: number) => String(n).padStart(2, '0')

export function versionWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "há 5 min", "há 3 h", "há 2 dias": quanto tempo faz que a versão foi guardada. */
export function versionAge(iso: string, now: Date): string {
  const ms = now.getTime() - Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'agora há pouco'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'há 1 dia' : `há ${days} dias`
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

export function HistoryDialog({
  history,
  title,
  now = new Date(),
  onPick,
  onRestore,
  onClose
}: HistoryDialogProps): React.JSX.Element {
  const dialog = useDialogFocus<HTMLDivElement>()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const { versions, selected, text } = history

  return (
    <div className="help-backdrop" onClick={onClose}>
      <div
        className="help history-dialog"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-label="Histórico de versões"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Histórico de versões · {title || 'Sem título'}</h2>
        {versions.length === 0 ? (
          <p className="history-empty">
            Ainda não há versões antigas desta nota. A cada sessão de edição, o texto de antes fica
            guardado aqui.
          </p>
        ) : (
          <div className="history-body">
            <ul className="history-list" aria-label="Versões">
              {versions.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    aria-current={v.id === selected}
                    onClick={() => onPick(v.id)}
                  >
                    <span className="history-when">{versionWhen(v.savedAt)}</span>
                    <span className="history-age">{versionAge(v.savedAt, now)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="history-preview">
              {text === null ? (
                <p className="history-loading">Abrindo…</p>
              ) : (
                <>
                  <div className="history-meta" data-testid="history-meta">
                    {wordsLabel(countWords(text))}
                  </div>
                  <pre data-testid="history-text">{text}</pre>
                </>
              )}
            </div>
          </div>
        )}
        <div className="trash-actions">
          {versions.length > 0 && (
            <button
              type="button"
              className="primary"
              disabled={text === null}
              title="O texto atual fica guardado como versão: dá para voltar atrás"
              onClick={onRestore}
            >
              Restaurar esta versão
            </button>
          )}
          <button type="button" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
