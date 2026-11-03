import { useRef, useState } from 'react'

interface BlockCardProps {
  name: string
  color: string
  onRename: (name: string) => void
  onAddNote: () => void
}

export function BlockCard({ name, color, onRename, onAddNote }: BlockCardProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)

  function finish(): void {
    if (draft !== null && !cancelled.current) onRename(draft)
    cancelled.current = false
    setDraft(null)
  }

  return (
    <div className="block-card" data-testid="block-card" style={{ borderColor: color }}>
      <div className="block-header" style={{ background: color }}>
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
      </div>
      <button type="button" className="block-add nodrag" onClick={onAddNote}>
        + nota
      </button>
    </div>
  )
}
