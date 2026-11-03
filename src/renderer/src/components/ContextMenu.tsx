import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Space } from '../../../core/model'
import { NOTE_COLORS, NOTE_ICONS, type NoteColor, type NoteIcon } from '../../../core/style'
import { COLOR_HEX, ICON_LABELS, NoteIconView } from '../style'

interface NoteContextMenuProps {
  x: number
  y: number
  color: NoteColor | null
  icon: NoteIcon | null
  space: Space
  onOpen: () => void
  onCopy: () => void
  onCopyWithTitle: () => void
  /** Template de prompt: preenche as variáveis {{nome}} numa caixa e copia. */
  onCopyTemplate: () => void
  onColor: (color: NoteColor | null) => void
  onIcon: (icon: NoteIcon | null) => void
  /** Move a nota para a outra aba (Notas ↔ Estudos). */
  onMove: (space: Space) => void
  onDelete: () => void
  onClose: () => void
}

export function NoteContextMenu({
  x,
  y,
  color,
  icon,
  space,
  onOpen,
  onCopy,
  onCopyWithTitle,
  onCopyTemplate,
  onColor,
  onIcon,
  onMove,
  onDelete,
  onClose
}: NoteContextMenuProps): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  // Abre onde o usuário clicou, mas sempre inteiro dentro da janela.
  const [position, setPosition] = useState({ left: x, top: y })
  useLayoutEffect(() => {
    const rect = root.current!.getBoundingClientRect()
    const margin = 8
    setPosition({
      left: Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin)),
      top: Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin))
    })
  }, [x, y])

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
    <div className="context-menu" role="menu" ref={root} style={position}>
      <button type="button" role="menuitem" onClick={act(onOpen)}>
        Abrir
      </button>
      <button type="button" role="menuitem" onClick={act(onCopy)}>
        Copiar
      </button>
      <button type="button" role="menuitem" onClick={act(onCopyWithTitle)}>
        Copiar com título
      </button>
      <button type="button" role="menuitem" onClick={act(onCopyTemplate)}>
        Copiar preenchendo {'{{variáveis}}'}…
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={act(() => onMove(space === 'notes' ? 'study' : 'notes'))}
      >
        {space === 'notes' ? 'Mover para Estudos' : 'Mover para Notas'}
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
      <button type="button" role="menuitem" className="context-danger" onClick={act(onDelete)}>
        Excluir nota
      </button>
    </div>
  )
}
