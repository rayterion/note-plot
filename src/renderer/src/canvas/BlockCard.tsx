import { LayoutGrid, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'

interface BlockCardProps {
  name: string
  color: string
  onRename: (name: string) => void
  onAddNote: () => void
  /** Exclui a categoria (as notas ficam, sem categoria). */
  onDelete: () => void
  /** Põe as notas do bloco em grade logo abaixo dele. */
  onArrange: () => void
  /** Só na aba Estudos: revisar os cards deste bloco. */
  onReview?: () => void
}

export function BlockCard({
  name,
  color,
  onRename,
  onAddNote,
  onDelete,
  onArrange,
  onReview
}: BlockCardProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)

  function finish(): void {
    if (draft !== null && !cancelled.current) onRename(draft)
    cancelled.current = false
    setDraft(null)
  }

  return (
    <div
      className="block-card"
      data-testid="block-card"
      style={{ '--block-color': color } as React.CSSProperties}
    >
      <div className="block-header">
        {draft !== null ? (
          <input
            className="block-name-input nodrag"
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={finish}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                cancelled.current = true
                e.currentTarget.blur()
              }
            }}
          />
        ) : (
          <span className="block-name" onDoubleClick={() => setDraft(name)}>
            {name}
          </span>
        )}
        <button
          type="button"
          className="block-delete nodrag"
          aria-label="Excluir categoria"
          title="Excluir categoria (as notas ficam, sem categoria)"
          onClick={onDelete}
        >
          <Trash2 size={13} />
        </button>
      </div>
      <div className="block-actions">
        <button type="button" className="block-add nodrag" onClick={onAddNote}>
          + nota
        </button>
        <button
          type="button"
          className="block-arrange nodrag"
          title="Organizar as notas deste bloco logo abaixo dele. Cada clique organiza de um jeito: grade, coluna, duas colunas, por título, mais recentes"
          onClick={onArrange}
        >
          <LayoutGrid size={12} aria-hidden />
          Organizar
        </button>
        {onReview && (
          <button type="button" className="block-review nodrag" onClick={onReview}>
            Revisar
          </button>
        )}
      </div>
    </div>
  )
}
