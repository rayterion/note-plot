import { useEffect, useState } from 'react'
import { reducedMotion } from './fade'

/** Igual a --t-pop (styles/tokens.css): a saída dos menus. */
export const POP_MS = 180

/** Mantém algo na tela até a animação de saída terminar. `leaving` liga a animação no CSS. */
export function usePresence(open: boolean, ms = POP_MS): { mounted: boolean; leaving: boolean } {
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  if (!open && shown && reducedMotion()) setShown(false)

  useEffect(() => {
    if (open) return
    const timer = setTimeout(() => setShown(false), ms)
    return () => clearTimeout(timer)
  }, [open, ms])

  return { mounted: open || (shown && !reducedMotion()), leaving: !open && shown }
}
