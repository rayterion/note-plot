// "N em destaque" sobre o canvas: o canvas é infinito, então a nota destacada pode estar longe da tela.

import { Bell, ChevronDown, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import { formatDay } from '../../../core/highlight'
import type { Id } from '../../../core/model'

export interface HighlightTrayNote {
  id: Id
  title: string
  highlightDate: string | null
}

export interface HighlightTrayProps {
  /** Notas em destaque na aba aberta. */
  notes: HighlightTrayNote[]
  onPick: (noteId: Id) => void
  onDismiss: (noteId: Id) => void
  onDismissAll: () => void
}

export function HighlightTray({
  notes,
  onPick,
  onDismiss,
  onDismissAll
}: HighlightTrayProps): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  if (notes.length === 0) return null
  const Chevron = open ? ChevronUp : ChevronDown

  return (
    <section className="highlight-tray" data-testid="highlight-tray">
      <button
        type="button"
        className="highlight-tray-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Bell size={14} />
        <span>{notes.length} em destaque</span>
        <Chevron size={14} />
      </button>
      {open && (
        <>
          <ul className="highlight-tray-list">
            {notes.map((n) => (
              <li key={n.id}>
                <button type="button" className="highlight-tray-note" onClick={() => onPick(n.id)}>
                  <span className={n.title ? undefined : 'untitled'}>
                    {n.title || 'Sem título'}
                  </span>
                  <small>{n.highlightDate && formatDay(n.highlightDate)}</small>
                </button>
                <button type="button" onClick={() => onDismiss(n.id)}>
                  Dispensar
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="highlight-tray-all" onClick={onDismissAll}>
            Dispensar todas
          </button>
        </>
      )}
    </section>
  )
}
