// Menu "Visão" da barra do canvas: preferências de como ver de longe e atalho para cada área.

import { Eye } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePresence } from '../theme/usePresence'

export interface ViewMenuProps {
  inheritColors: boolean
  onInheritColors: (on: boolean) => void
  showMinimap: boolean
  onShowMinimap: (on: boolean) => void
  areas: { id: string; name: string; color: string }[]
  onGoToArea: (id: string) => void
}

export function ViewMenu({
  inheritColors,
  onInheritColors,
  showMinimap,
  onShowMinimap,
  areas,
  onGoToArea
}: ViewMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const { mounted, leaving } = usePresence(open)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    // Na captura: o canvas segura o evento para arrastar o fundo.
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [open])

  const sorted = [...areas].sort((a, b) => a.name.localeCompare(b.name, 'pt'))

  return (
    <div className="view-menu" ref={root}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Como ver o canvas de longe, e ir para uma área"
        onClick={() => setOpen((o) => !o)}
      >
        <Eye size={16} aria-hidden />
        <span>Visão</span>
      </button>
      {mounted && (
        <div
          className="view-menu-list popover"
          role="menu"
          aria-label="Visão"
          data-leaving={leaving || undefined}
          inert={leaving}
        >
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={inheritColors}
            title="De longe, a nota sem cor própria fica com um tom da cor do seu primeiro bloco"
            onClick={() => onInheritColors(!inheritColors)}
          >
            <span className="view-check" aria-hidden>
              {inheritColors ? '✓' : ''}
            </span>
            Notas sem cor usam a cor do bloco
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showMinimap}
            onClick={() => onShowMinimap(!showMinimap)}
          >
            <span className="view-check" aria-hidden>
              {showMinimap ? '✓' : ''}
            </span>
            Minimapa
          </button>
          <div className="view-menu-heading">Ir para área</div>
          {sorted.length === 0 ? (
            <p className="view-menu-empty">
              Nenhuma área. Crie com “Nova área” ou agrupando notas.
            </p>
          ) : (
            sorted.map((a) => (
              <button
                key={a.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onGoToArea(a.id)
                }}
              >
                <span className="view-area-dot" style={{ background: a.color }} aria-hidden />
                {a.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
