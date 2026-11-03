import { useEffect, useRef, useState } from 'react'
import { bodyFromText } from '../../../core/text'

interface NoteCardProps {
  title: string
  text: string
  onSave: (text: string) => void
  /** Nota recém-criada: já abre no editor. */
  startEditing?: boolean
}

export function NoteCard({
  title,
  text,
  onSave,
  startEditing = false
}: NoteCardProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(startEditing ? text : null)
  const editor = useRef<HTMLTextAreaElement>(null)

  // O React Flow mostra um nó novo só depois de medi-lo; até lá o navegador recusa o foco.
  // Então tentamos por alguns quadros até o editor aceitar.
  useEffect(() => {
    if (!startEditing) return
    let frames = 0
    let raf = 0
    const tryFocus = () => {
      const el = editor.current
      if (!el) return
      el.focus()
      if (document.activeElement !== el && frames++ < 60) raf = requestAnimationFrame(tryFocus)
    }
    tryFocus()
    return () => cancelAnimationFrame(raf)
  }, [startEditing])

  if (draft !== null) {
    return (
      <div className="note-card editing" data-testid="note-card">
        <textarea
          ref={editor}
          className="note-editor nodrag nowheel nopan"
          value={draft}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            onSave(draft)
            setDraft(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.blur()
          }}
        />
      </div>
    )
  }

  return (
    <div className="note-card" data-testid="note-card" onDoubleClick={() => setDraft(text)}>
      <div className={title ? 'note-title' : 'note-title untitled'}>{title || 'Sem título'}</div>
      <div className="note-body" data-testid="note-body">
        {bodyFromText(text)}
      </div>
    </div>
  )
}
