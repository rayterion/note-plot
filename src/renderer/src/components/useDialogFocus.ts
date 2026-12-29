import { useEffect, useRef, useState } from 'react'

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/**
 * Teclado numa caixa sobre a tela: o foco entra nela (a não ser que um campo já o tenha), o Tab dá a
 * volta por dentro e, ao fechar, o foco volta para onde estava. A caixa precisa de tabIndex={-1}.
 */
export function useDialogFocus<T extends HTMLElement>(): React.RefObject<T | null> {
  const dialog = useRef<T>(null)
  // Lido na primeira renderização: depois dela um autoFocus já teria mudado o foco.
  const [opener] = useState(() => document.activeElement)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (!el.contains(document.activeElement)) el.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const first = items[0]
      const last = items.at(-1)
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === el)) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && at === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    el.addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('keydown', onKey)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [opener])

  return dialog
}
