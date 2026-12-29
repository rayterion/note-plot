// Barra da seleção (Shift+arrastar ou Ctrl+clique, 2 ou mais notas): a mesma ação em todas de uma vez.

import { BoxSelect, FolderInput, Palette, Tag, Tags, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Id, Space } from '../../../core/model'
import { NOTE_COLORS, type NoteColor } from '../../../core/style'
import { NOTE_COLOR_CSS } from '../style'
import type { MenuBlock } from './ContextMenu'

interface SelectionBarProps {
  count: number
  space: Space
  /** Blocos da aba aberta. */
  blocks: MenuBlock[]
  onColor: (color: NoteColor | null) => void
  onCategory: (blockId: Id) => void
  onTag: (tag: string) => void
  onMove: (space: Space) => void
  onDelete: () => void
  /** Envolve a seleção (e os blocos selecionados) numa área nova. */
  onGroup: () => void
  /** Aba Estudos: o botão "Revisar seleção". */
  children?: React.ReactNode
}

type Open = 'color' | 'category' | 'tag' | null

export function SelectionBar({
  count,
  space,
  blocks,
  onColor,
  onCategory,
  onTag,
  onMove,
  onDelete,
  onGroup,
  children
}: SelectionBarProps): React.JSX.Element {
  const [open, setOpen] = useState<Open>(null)
  const [tag, setTag] = useState('')
  const toggle = (which: Open) => setOpen((current) => (current === which ? null : which))
  const done = (action: () => void) => () => {
    action()
    setOpen(null)
  }

  return (
    <div className="selection-bar" data-testid="selection-bar" role="toolbar" aria-label="Seleção">
      {open === 'color' && (
        <div className="selection-pop context-swatches" role="menu" aria-label="Cor">
          <button
            type="button"
            role="menuitem"
            aria-label="Sem cor"
            className="swatch none"
            onClick={done(() => onColor(null))}
          />
          {NOTE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="menuitem"
              aria-label={c}
              title={c}
              className="swatch"
              style={{ background: NOTE_COLOR_CSS[c] }}
              onClick={done(() => onColor(c))}
            />
          ))}
        </div>
      )}
      {open === 'category' && (
        <div className="selection-pop selection-list" role="menu" aria-label="Categoria">
          {blocks.length === 0 ? (
            <div className="context-empty">Nenhum bloco nesta aba</div>
          ) : (
            blocks.map((b) => (
              <button
                key={b.id}
                type="button"
                role="menuitem"
                onClick={done(() => onCategory(b.id))}
              >
                <span className="context-category-dot" style={{ background: b.color }} />
                {b.name}
              </button>
            ))
          )}
        </div>
      )}
      {open === 'tag' && (
        <form
          className="selection-pop selection-tag"
          onSubmit={(e) => {
            e.preventDefault()
            if (!tag.trim()) return
            onTag(tag)
            setTag('')
            setOpen(null)
          }}
        >
          <input
            autoFocus
            aria-label="Tag para a seleção"
            placeholder="Tag para todas…"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              e.preventDefault()
              e.stopPropagation()
              setOpen(null)
            }}
          />
          <button type="submit">Adicionar</button>
        </form>
      )}
      <div className="selection-actions">
        <span className="selection-count" data-testid="selection-count">
          {count} notas selecionadas
        </span>
        <button type="button" aria-expanded={open === 'color'} onClick={() => toggle('color')}>
          <Palette size={14} aria-hidden /> Cor
        </button>
        <button
          type="button"
          title="Envolver a seleção numa área colorida (Ctrl+G)"
          onClick={done(onGroup)}
        >
          <BoxSelect size={14} aria-hidden /> Agrupar em área
        </button>
        <button
          type="button"
          aria-expanded={open === 'category'}
          onClick={() => toggle('category')}
        >
          <Tags size={14} aria-hidden /> Categoria
        </button>
        <button type="button" aria-expanded={open === 'tag'} onClick={() => toggle('tag')}>
          <Tag size={14} aria-hidden /> Tag
        </button>
        <button type="button" onClick={() => onMove(space === 'notes' ? 'study' : 'notes')}>
          <FolderInput size={14} aria-hidden />
          {space === 'notes' ? 'Mover para Estudos' : 'Mover para Notas'}
        </button>
        <button
          type="button"
          className="selection-danger"
          title="As notas vão para a lixeira da pasta; dá para desfazer"
          onClick={onDelete}
        >
          <Trash2 size={14} aria-hidden /> Excluir
        </button>
        {children}
      </div>
    </div>
  )
}
