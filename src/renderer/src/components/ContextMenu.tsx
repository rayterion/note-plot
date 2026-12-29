import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Id, Space } from '../../../core/model'
import { NOTE_COLORS, NOTE_ICONS, type NoteColor, type NoteIcon } from '../../../core/style'
import { NOTE_COLOR_CSS, ICON_LABELS, NoteIconView } from '../style'
import { HighlightDateField } from './HighlightDateField'
import { TagEditor } from './TagEditor'

export interface MenuBlock {
  id: Id
  name: string
  color: string
}

interface NoteContextMenuProps {
  x: number
  y: number
  color: NoteColor | null
  icon: NoteIcon | null
  space: Space
  /** Blocos da aba aberta (a nota só pode entrar em blocos do mesmo espaço). */
  blocks: MenuBlock[]
  /** Blocos em que a nota está. */
  categoryIds: Id[]
  highlightDate: string | null
  /** O menu fica aberto: dá para corrigir a data. */
  onHighlightChange: (date: string | null) => void
  /** Marcar põe a nota no bloco; desmarcar tira. O menu fica aberto para marcar outros. */
  onToggleCategory: (blockId: Id, checked: boolean) => void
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
  /** Cópia da nota ao lado dela. */
  onDuplicate?: () => void
  /** Versões antigas do texto. */
  onHistory?: () => void
  tags?: string[]
  /** Tags já usadas na pasta, para sugerir. */
  knownTags?: string[]
  /** O menu fica aberto: dá para pôr várias tags. */
  onTagsChange?: (tags: string[]) => void
}

export function NoteContextMenu({
  x,
  y,
  color,
  icon,
  space,
  blocks,
  categoryIds,
  highlightDate,
  onHighlightChange,
  onToggleCategory,
  onOpen,
  onCopy,
  onCopyWithTitle,
  onCopyTemplate,
  onColor,
  onIcon,
  onMove,
  onDelete,
  onClose,
  onDuplicate,
  onHistory,
  tags = [],
  knownTags = [],
  onTagsChange
}: NoteContextMenuProps): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  // Abre onde o usuário clicou, mas sempre inteiro dentro da janela.
  const [position, setPosition] = useState({ left: x, top: y })
  useLayoutEffect(() => {
    // offset*, não getBoundingClientRect: o menu abre encolhido (np-pop) e pareceria menor do que é.
    const { offsetWidth: width, offsetHeight: height } = root.current!
    const margin = 8
    setPosition({
      left: Math.max(margin, Math.min(x, window.innerWidth - width - margin)),
      top: Math.max(margin, Math.min(y, window.innerHeight - height - margin))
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
      {onDuplicate && (
        <button type="button" role="menuitem" onClick={act(onDuplicate)}>
          Duplicar
        </button>
      )}
      {onHistory && (
        <button type="button" role="menuitem" onClick={act(onHistory)}>
          Histórico de versões…
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={act(() => onMove(space === 'notes' ? 'study' : 'notes'))}
      >
        {space === 'notes' ? 'Mover para Estudos' : 'Mover para Notas'}
      </button>
      <div className="context-section">Categorias</div>
      {blocks.length === 0 ? (
        <div className="context-empty">Nenhum bloco nesta aba</div>
      ) : (
        blocks.map((b) => {
          const checked = categoryIds.includes(b.id)
          return (
            <button
              key={b.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={checked}
              className="context-category"
              onClick={() => onToggleCategory(b.id, !checked)}
            >
              <span className="context-check" aria-hidden>
                {checked ? '✓' : ''}
              </span>
              <span className="context-category-dot" style={{ background: b.color }} />
              <span className="context-category-name">{b.name}</span>
            </button>
          )
        })
      )}
      {onTagsChange && (
        <>
          <div className="context-section">Tags</div>
          <div className="context-tags">
            <TagEditor tags={tags} known={knownTags} onChange={onTagsChange} />
          </div>
        </>
      )}
      <div className="context-section">Destacar a partir de</div>
      <div className="context-highlight">
        <HighlightDateField date={highlightDate} onChange={onHighlightChange} />
      </div>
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
            style={{ background: NOTE_COLOR_CSS[c] }}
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
