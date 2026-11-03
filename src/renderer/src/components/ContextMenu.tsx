import { useEffect, useRef } from 'react'
import { NOTE_COLORS, NOTE_ICONS, type NoteColor, type NoteIcon } from '../../../core/style'
import { COLOR_HEX, ICON_LABELS, NoteIconView } from '../style'

interface NoteContextMenuProps {
  x: number
  y: number
  color: NoteColor | null
  icon: NoteIcon | null
  onOpen: () => void
  onCopy: () => void
  onCopyWithTitle: () => void
  onColor: (color: NoteColor | null) => void
  onIcon: (icon: NoteIcon | null) => void
  onClose: () => void
}

export function NoteContextMenu({
  x,
  y,
  color,
  icon,
  onOpen,
  onCopy,
  onCopyWithTitle,
  onColor,
  onIcon,
  onClose
}: NoteContextMenuProps): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  const act = (fn: () => void) => () => {
    fn()
    onClose()
  }

  return (
    <div className="context-menu" role="menu" ref={root} style={{ left: x, top: y }}>
      <button type="button" role="menuitem" onClick={act(onOpen)}>
        Abrir
      </button>
      <button type="button" role="menuitem" onClick={act(onCopy)}>
        Copiar
      </button>
      <button type="button" role="menuitem" onClick={act(onCopyWithTitle)}>
        Copiar com título
      </button>
      <div className="context-section">Cor</div>
      <div className="context-swatches">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={color === null}
          aria-label="Sem cor"
          className="swatch none"
          onClick={act(() => onColor(null))}
        />
        {NOTE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="menuitemradio"
            aria-checked={color === c}
            aria-label={c}
            title={c}
            className="swatch"
            style={{ background: COLOR_HEX[c] }}
            onClick={act(() => onColor(c))}
          />
        ))}
      </div>
      <div className="context-section">Ícone</div>
      <div className="context-icons">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={icon === null}
          aria-label="Sem ícone"
          title="Sem ícone"
          onClick={act(() => onIcon(null))}
        >
          –
        </button>
        {NOTE_ICONS.map((i) => (
          <button
            key={i}
            type="button"
            role="menuitemradio"
            aria-checked={icon === i}
            aria-label={ICON_LABELS[i]}
            title={ICON_LABELS[i]}
            onClick={act(() => onIcon(i))}
          >
            <NoteIconView icon={i} size={16} />
          </button>
        ))}
      </div>
    </div>
  )
}
