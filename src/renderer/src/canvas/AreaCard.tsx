// Área no canvas: um retângulo colorido com uma aba (nome, cor, ações). O miolo deixa passar o
// mouse para o canvas; de longe (ou recolhida), o nome aparece grande no meio.

import { ChevronsDownUp, ChevronsUpDown, LayoutGrid, Palette, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AREA_COLORS } from '../../../core/areas'
import { AREA_DRAG_HANDLE } from './flow'

export interface AreaCardProps {
  name: string
  color: string
  collapsed: boolean
  noteCount: number
  dueCount: number
  /** Só na aba Estudos. */
  reviewable: boolean
  /** Acabou de nascer: o nome já vem aberto para digitar. */
  renaming: boolean
  onRename: (name: string) => void
  onRenameCancel: () => void
  onRecolor: (color: string) => void
  onToggleCollapse: () => void
  onArrange: () => void
  onDelete: () => void
  onReview: () => void
  /** Clique no nome grande: enquadra a área. */
  onFocus: () => void
}

const notesLabel = (n: number) => (n === 1 ? '1 nota' : `${n} notas`)

function ColorPalette({
  color,
  onPick
}: {
  color: string
  onPick: (color: string) => void
}): React.JSX.Element {
  const custom = useRef<HTMLInputElement>(null)
  // O seletor nativo dispara "input" a cada passo do arrasto: só o "change" (ao fechar) grava.
  useEffect(() => {
    const el = custom.current
    if (!el) return
    const onChange = () => onPick(el.value)
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [onPick])
  return (
    <div className="area-palette nodrag nopan" role="group" aria-label="Cores">
      {AREA_COLORS.map((c) => (
        <button
          key={c.hex}
          type="button"
          className="area-swatch nodrag"
          aria-label={c.name}
          title={c.name}
          aria-pressed={c.hex.toLowerCase() === color.toLowerCase()}
          style={{ background: c.hex }}
          onClick={() => onPick(c.hex)}
        />
      ))}
      <label className="area-custom-color" title="Escolher qualquer cor">
        <input ref={custom} type="color" aria-label="Outra cor" defaultValue={color} />
      </label>
    </div>
  )
}

export function AreaCard({
  name,
  color,
  collapsed,
  noteCount,
  dueCount,
  reviewable,
  renaming,
  onRename,
  onRenameCancel,
  onRecolor,
  onToggleCollapse,
  onArrange,
  onDelete,
  onReview,
  onFocus
}: AreaCardProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(renaming ? name : null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const cancelled = useRef(false)
  const input = useRef<HTMLInputElement>(null)

  const [wasRenaming, setWasRenaming] = useState(renaming)
  if (renaming !== wasRenaming) {
    setWasRenaming(renaming)
    if (renaming) setDraft(name)
  }

  useEffect(() => {
    if (draft === null) return
    input.current?.focus()
    input.current?.select()
    // Só ao abrir o campo: selecionar de novo a cada letra apagaria o que foi digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft === null])

  function finish(): void {
    if (draft !== null) {
      if (cancelled.current) onRenameCancel()
      else onRename(draft)
    }
    cancelled.current = false
    setDraft(null)
  }

  return (
    <div
      className={collapsed ? 'area-card collapsed' : 'area-card'}
      data-testid="area-card"
      style={{ '--area-color': color } as React.CSSProperties}
    >
      <div className={`area-tab ${AREA_DRAG_HANDLE}`} data-testid="area-tab">
        {draft !== null ? (
          <input
            ref={input}
            className="area-name-input nodrag"
            aria-label="Nome da área"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={finish}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                cancelled.current = true
                e.currentTarget.blur()
              }
            }}
          />
        ) : (
          <span
            className="area-name"
            title="Duplo clique para renomear; arraste a aba para mover a área com o que está dentro"
            onDoubleClick={() => setDraft(name)}
          >
            {name}
          </span>
        )}
        <span className="area-count">{notesLabel(noteCount)}</span>
        <span className="area-actions">
          <button
            type="button"
            className="area-color-button nodrag"
            aria-label="Cor da área"
            title="Cor da área"
            aria-expanded={paletteOpen}
            onClick={() => setPaletteOpen((open) => !open)}
          >
            <Palette size={13} aria-hidden />
          </button>
          <button
            type="button"
            className="nodrag"
            aria-label="Organizar"
            title="Organizar as notas desta área dentro dela. Cada clique organiza de um jeito"
            onClick={onArrange}
          >
            <LayoutGrid size={13} aria-hidden />
          </button>
          <button
            type="button"
            className="nodrag"
            aria-label={collapsed ? 'Expandir' : 'Recolher'}
            title={
              collapsed
                ? 'Mostrar de novo as notas desta área'
                : 'Esconder as notas desta área (ficam no lugar)'
            }
            onClick={onToggleCollapse}
          >
            {collapsed ? (
              <ChevronsUpDown size={13} aria-hidden />
            ) : (
              <ChevronsDownUp size={13} aria-hidden />
            )}
          </button>
          {reviewable && (
            <button
              type="button"
              className="area-review nodrag"
              aria-label={`Revisar (${dueCount})`}
              title="Revisar os cards vencidos desta área"
              onClick={onReview}
            >
              Revisar{dueCount > 0 && <span className="area-due">{dueCount}</span>}
            </button>
          )}
          <button
            type="button"
            className="area-delete nodrag"
            aria-label="Excluir área"
            title="Excluir a área (as notas ficam onde estão)"
            onClick={onDelete}
          >
            <Trash2 size={13} aria-hidden />
          </button>
        </span>
        {paletteOpen && (
          <ColorPalette
            color={color}
            onPick={(picked) => {
              setPaletteOpen(false)
              onRecolor(picked)
            }}
          />
        )}
      </div>
      {/* Recolhida, o nome aparece grande no meio. No zoom de mapa quem mostra é o canvas, por cima das notas. */}
      {collapsed && (
        <button
          type="button"
          className="area-label nodrag nopan"
          title={collapsed ? 'Duplo clique para expandir' : 'Ir para esta área'}
          onClick={onFocus}
          onDoubleClick={(e) => {
            e.stopPropagation()
            if (collapsed) onToggleCollapse()
          }}
        >
          <span className="area-label-name">{name}</span>
          <span className="area-label-count">
            {notesLabel(noteCount)}
            {reviewable && dueCount > 0 && ` · ${dueCount} para revisar`}
          </span>
        </button>
      )}
    </div>
  )
}
