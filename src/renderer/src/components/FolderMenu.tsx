import { useEffect, useRef, useState } from 'react'
import type { RecentFolder } from '../../../shared/ipc'

interface FolderMenuProps {
  current: string
  recent: RecentFolder[]
  onOpen: (folder: string) => void
  onChoose: () => void
  onOpenTrash: () => void
}

export function FolderMenu({
  current,
  recent,
  onOpen,
  onChoose,
  onOpenTrash
}: FolderMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const others = recent.filter((r) => r.folder !== current)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const choose = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }

  return (
    <div className="folder-menu" ref={root}>
      <button
        type="button"
        className="folder-path"
        data-testid="folder-path"
        title={current}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <bdi dir="ltr">{current}</bdi>
      </button>
      {open && (
        <div className="folder-menu-list popover" role="menu">
          {others.map((r) => (
            <button
              key={r.folder}
              type="button"
              role="menuitem"
              disabled={!r.exists}
              title={r.folder}
              onClick={choose(() => onOpen(r.folder))}
            >
              {r.folder}
              {!r.exists && <span className="folder-missing">(não encontrada)</span>}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            className="folder-choose"
            onClick={choose(onChoose)}
          >
            Escolher outra pasta…<kbd>Ctrl+O</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            className="folder-trash"
            onClick={choose(onOpenTrash)}
          >
            Lixeira da pasta…
          </button>
        </div>
      )}
    </div>
  )
}
