// Tema da janela e, para a noite, o conforto: quanto brilham o texto e as cores.

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Theme } from '../../../core/theme'
import type { Comfort } from '../theme/comfort'
import { usePresence } from '../theme/usePresence'

export interface ThemeMenuProps {
  theme: Theme
  comfort: Comfort
  onTheme: (theme: Theme) => void
  onComfort: (comfort: Comfort) => void
}

const THEME_OPTIONS: { id: Theme; label: string; Icon: LucideIcon }[] = [
  { id: 'system', label: 'Sistema', Icon: Monitor },
  { id: 'light', label: 'Claro', Icon: Sun },
  { id: 'dark', label: 'Noite', Icon: Moon }
]

const COMFORT_OPTIONS: { id: Comfort; label: string }[] = [
  { id: 'soft', label: 'Suave' },
  { id: 'medium', label: 'Médio' },
  { id: 'strong', label: 'Forte' }
]

export function ThemeMenu({
  theme,
  comfort,
  onTheme,
  onComfort
}: ThemeMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const { mounted, leaving } = usePresence(open)
  const root = useRef<HTMLDivElement>(null)
  const Current = THEME_OPTIONS.find((o) => o.id === theme)!.Icon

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

  return (
    <div className="theme-menu" ref={root}>
      <button
        type="button"
        className="icon-button"
        aria-label="Tema"
        title="Tema: claro, noite ou o do sistema"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Current size={16} aria-hidden />
      </button>
      {mounted && (
        <div
          className="popover theme-menu-list"
          role="menu"
          aria-label="Tema"
          data-leaving={leaving || undefined}
          inert={leaving}
        >
          <div className="segmented" role="group" aria-label="Tema da janela">
            {THEME_OPTIONS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={theme === id}
                onClick={() => onTheme(id)}
              >
                <Icon size={15} aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <div className="popover-heading">Conforto da noite</div>
          <div className="segmented" role="group" aria-label="Conforto da noite">
            {COMFORT_OPTIONS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={comfort === id}
                onClick={() => onComfort(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="theme-menu-note">
            Brilho do texto e força das cores no tema da noite. Se ficar uma imagem na vista ao
            desviar o olhar, tente “Suave”.
          </p>
        </div>
      )}
    </div>
  )
}
