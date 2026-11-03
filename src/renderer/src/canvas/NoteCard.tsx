import { useState } from 'react'
import { bodyFromText } from '../../../core/text'

interface NoteCardProps {
  title: string
  text: string
  onSave: (text: string) => void
}

export function NoteCard({ title, text, onSave }: NoteCardProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)

  if (draft !== null) {
    return (
      <div className="note-card editing" data-testid="note-card">
        <textarea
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
