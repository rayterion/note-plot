// Cartão de nota no canvas. Não edita: abrir leva ao painel lateral (arquivos podem ser enormes).

import { Copy } from 'lucide-react'
import type { NoteColor, NoteIcon } from '../../../core/style'
import type { StudyBadge } from '../../../core/studyService'
import { badgeLabel } from '../study/badge'
import { COLOR_HEX, NoteIconView, wordsLabel } from '../style'

export interface NoteCardProps {
  title: string
  preview: string
  /** Nota longa: mostra só título e tamanho. */
  long: boolean
  words: number
  color: NoteColor | null
  icon: NoteIcon | null
  /** Só no espaço Estudos. */
  study?: StudyBadge | null
  onOpen: () => void
  onCopy: () => void
}

export function NoteCard({
  title,
  preview,
  long,
  words,
  color,
  icon,
  study,
  onOpen,
  onCopy
}: NoteCardProps): React.JSX.Element {
  return (
    <div
      className={long ? 'note-card long' : 'note-card'}
      data-testid="note-card"
      data-color={color ?? undefined}
      style={color ? ({ '--note-color': COLOR_HEX[color] } as React.CSSProperties) : undefined}
      onDoubleClick={onOpen}
    >
      <div className="note-head">
        {icon && <NoteIconView icon={icon} />}
        <span className={title ? 'note-title' : 'note-title untitled'}>
          {title || 'Sem título'}
        </span>
        <button
          type="button"
          className="note-copy nodrag"
          title="Copiar o conteúdo (Ctrl+Shift+C)"
          aria-label="Copiar"
          onClick={(e) => {
            e.stopPropagation()
            onCopy()
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <Copy size={13} />
        </button>
      </div>
      {!long && preview && (
        <div className="note-body" data-testid="note-body">
          {preview}
        </div>
      )}
      {long && (
        <div className="note-size" data-testid="note-size">
          {wordsLabel(words)}
        </div>
      )}
      {study && (
        <div className="study-badge" data-testid="study-badge" data-status={study.status}>
          {badgeLabel(study)}
        </div>
      )}
    </div>
  )
}

export interface FarNoteCardProps {
  title: string
  color: NoteColor | null
  icon: NoteIcon | null
  onOpen: () => void
}

/**
 * Cartão visto de longe: só ícone e título, em letra que cresce com o afastamento (--far-title, posto
 * uma vez no canvas) e com a cor ocupando o cartão inteiro, para reconhecer cada caixa sem aproximar.
 */
export function FarNoteCard({ title, color, icon, onOpen }: FarNoteCardProps): React.JSX.Element {
  return (
    <div
      className="note-card far"
      data-testid="note-card"
      data-color={color ?? undefined}
      style={color ? ({ '--note-color': COLOR_HEX[color] } as React.CSSProperties) : undefined}
      onDoubleClick={onOpen}
    >
      {/* Ícone na mesma linha do título: não rouba uma linha das três que cabem. */}
      <span className="far-title">
        {icon && <NoteIconView icon={icon} size={14} />}
        {title || 'Sem título'}
      </span>
    </div>
  )
}
