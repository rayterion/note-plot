import { useEffect, useState } from 'react'
import type { ToastState, UndoAction } from '../store/panel'

const VISIBLE_MS = 2200
/** Com "Desfazer", o aviso fica mais tempo na tela. */
const UNDO_VISIBLE_MS = 7000

interface ToastProps {
  toast: ToastState | null
  onUndo: (undo: UndoAction) => void
}

export function Toast({ toast, onUndo }: ToastProps): React.JSX.Element | null {
  const [hiddenSeq, setHiddenSeq] = useState(0)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(
      () => setHiddenSeq(toast.seq),
      toast.undo ? UNDO_VISIBLE_MS : VISIBLE_MS
    )
    return () => clearTimeout(timer)
  }, [toast])

  if (!toast || toast.seq === hiddenSeq) return null
  return (
    <div className="toast" key={toast.seq}>
      <span role="status">{toast.message}</span>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            setHiddenSeq(toast.seq)
            onUndo(toast.undo!)
          }}
        >
          Desfazer
        </button>
      )}
    </div>
  )
}
