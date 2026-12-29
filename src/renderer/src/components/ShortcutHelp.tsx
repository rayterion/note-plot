import { useEffect } from 'react'
import { SHORTCUTS } from '../shortcuts'
import { useDialogFocus } from './useDialogFocus'

export function ShortcutHelp({ onClose }: { onClose: () => void }): React.JSX.Element {
  const dialog = useDialogFocus<HTMLDivElement>()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="help-backdrop" onClick={onClose}>
      <div
        className="help shortcut-help"
        role="dialog"
        aria-label="Atalhos"
        ref={dialog}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Atalhos</h2>
        <div className="shortcut-list">
          <table>
            <tbody>
              {SHORTCUTS.map((s) => (
                <tr key={s.keys}>
                  <td>
                    <kbd>{s.keys}</kbd>
                  </td>
                  <td>{s.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="trash-actions">
          <button type="button" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
