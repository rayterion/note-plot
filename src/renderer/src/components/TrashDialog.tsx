import { useEffect, useState } from 'react'
import type { TrashItem } from '../../../core/board'
import type { Id } from '../../../core/model'
import { useDialogFocus } from './useDialogFocus'

interface TrashDialogProps {
  items: TrashItem[]
  onRestore: (trashId: Id) => void
  onEmpty: () => void
  onClose: () => void
}

const pad = (n: number) => String(n).padStart(2, '0')

function when(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function kindLabel(item: TrashItem): string {
  if (item.kind === 'block') {
    return `Categoria · ${item.noteCount === 1 ? '1 nota' : `${item.noteCount} notas`}`
  }
  const tab = item.space === 'study' ? 'Estudos' : 'Notas'
  return item.kind === 'area' ? `Área · ${tab}` : `Nota · ${tab}`
}

/** Lixeira da pasta (.noteplot/trash): restaurar a qualquer momento ou apagar de vez. */
export function TrashDialog({
  items,
  onRestore,
  onEmpty,
  onClose
}: TrashDialogProps): React.JSX.Element {
  const dialog = useDialogFocus<HTMLDivElement>()
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (confirming) setConfirming(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirming, onClose])

  const count = items.length === 1 ? '1 item' : `${items.length} itens`

  return (
    <div className="help-backdrop" onClick={onClose}>
      <div
        className="help trash-dialog"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-label="Lixeira"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Lixeira da pasta</h2>
        {items.length === 0 ? (
          <p className="trash-empty">A lixeira está vazia.</p>
        ) : (
          <ul className="trash-list">
            {items.map((item) => (
              <li key={item.id} className="trash-item">
                <div className="trash-item-text">
                  <span className="trash-title">{item.title || 'Sem título'}</span>
                  <span className="trash-meta">
                    {kindLabel(item)} · excluída em {when(item.deletedAt)}
                  </span>
                </div>
                <button type="button" onClick={() => onRestore(item.id)}>
                  Restaurar
                </button>
              </li>
            ))}
          </ul>
        )}
        {confirming && (
          <div className="trash-confirm" role="alert">
            <span>
              Apagar {count} de vez? Os arquivos saem de .noteplot/trash e não dá para desfazer.
            </span>
            <button
              type="button"
              className="danger"
              onClick={() => {
                setConfirming(false)
                onEmpty()
              }}
            >
              Apagar de vez
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
          </div>
        )}
        <div className="trash-actions">
          {items.length > 0 && !confirming && (
            <button type="button" className="danger-outline" onClick={() => setConfirming(true)}>
              Esvaziar lixeira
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
