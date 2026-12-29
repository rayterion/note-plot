// Cartão de nota no canvas. Não edita: abrir leva ao painel lateral (arquivos podem ser enormes).

import { Bell, Copy } from 'lucide-react'
import { cardSources } from '../../../core/card'
import type { CheckProgress } from '../../../core/checklist'
import { formatDay } from '../../../core/highlight'
import type { NoteColor, NoteIcon } from '../../../core/style'
import type { StudyBadge } from '../../../core/studyService'
import { RichInline, RichText, hasInlineMath } from '../rich/RichText'
import { badgeLabel, badgeTitle } from '../study/badge'
import { NOTE_COLOR_CSS, NoteIconView, wordsLabel } from '../style'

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
  /** Dia do destaque, se a nota está em destaque hoje. */
  highlight?: string | null
  tags?: string[]
  /** Tarefas `[ ]` / `[x]` do texto inteiro; null = nenhuma. */
  checks?: CheckProgress | null
  onOpen: () => void
  onCopy: () => void
  onDismissHighlight?: () => void
  /** Clique na caixinha de uma tarefa (a de número `index` no texto). */
  onToggleCheck?: (index: number) => void
  /** Clique numa tag: busca as notas com ela. */
  onTagClick?: (tag: string) => void
}

/** Tags mostradas no cartão; o resto vira "+N". */
const CARD_TAGS = 3

const tasksLabel = ({ done, total }: CheckProgress) =>
  `${done}/${total} ${total === 1 ? 'tarefa' : 'tarefas'}`

/**
 * O corpo de uma nota curta, com a formatação (títulos, listas, fórmulas, tarefas). Num card de
 * estudo com pergunta, o cartão mostra só a frente, com as lacunas escondidas: o canvas não entrega
 * a resposta.
 */
function NoteBody({
  preview,
  isCard,
  onToggleCheck
}: {
  preview: string
  isCard: boolean
  onToggleCheck?: (index: number) => void
}): React.JSX.Element {
  const front = isCard ? cardSources(preview).front : null
  return (
    <RichText
      className="note-body"
      testId="note-body"
      source={front ?? preview}
      cloze={isCard ? 'hide' : 'show'}
      // Só com o texto inteiro o número da tarefa bate com o do arquivo.
      onToggleTask={front === null ? onToggleCheck : undefined}
    />
  )
}

export function NoteCard({
  title,
  preview,
  long,
  words,
  color,
  icon,
  study,
  highlight,
  tags = [],
  checks = null,
  onOpen,
  onCopy,
  onDismissHighlight,
  onToggleCheck,
  onTagClick
}: NoteCardProps): React.JSX.Element {
  const className = ['note-card', long && 'long', highlight && 'highlighted']
    .filter(Boolean)
    .join(' ')
  return (
    <div
      className={className}
      data-testid="note-card"
      data-color={color ?? undefined}
      style={color ? ({ '--note-color': NOTE_COLOR_CSS[color] } as React.CSSProperties) : undefined}
      onDoubleClick={onOpen}
    >
      {/* Antes do texto: o cartão corta o que passa da altura máxima. */}
      {highlight && (
        <div className="note-highlight" data-testid="note-highlight">
          <Bell size={12} />
          <span>Destaque · {formatDay(highlight)}</span>
          <button
            type="button"
            className="nodrag"
            aria-label="Dispensar destaque"
            title="Dispensar o destaque desta nota"
            onClick={(e) => {
              e.stopPropagation()
              onDismissHighlight?.()
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            Dispensar
          </button>
        </div>
      )}
      <div className="note-head">
        {icon && <NoteIconView icon={icon} />}
        <span className={title ? 'note-title' : 'note-title untitled'}>
          {title ? hasInlineMath(title) ? <RichInline source={title} /> : title : 'Sem título'}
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
      {/* Antes do texto, como o destaque: uma prévia comprida não empurra as tags para fora. */}
      {tags.length > 0 && (
        <div className="note-tags" data-testid="note-tags">
          {tags.slice(0, CARD_TAGS).map((tag) => (
            <button
              key={tag}
              type="button"
              className="note-tag nodrag"
              title={`Buscar as notas com a tag ${tag}`}
              onClick={(e) => {
                e.stopPropagation()
                onTagClick?.(tag)
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              #{tag}
            </button>
          ))}
          {tags.length > CARD_TAGS && (
            <span className="note-tag-more" title={tags.slice(CARD_TAGS).join(', ')}>
              +{tags.length - CARD_TAGS}
            </span>
          )}
        </div>
      )}
      {!long && preview && (
        <NoteBody preview={preview} isCard={Boolean(study)} onToggleCheck={onToggleCheck} />
      )}
      {long && (
        <div className="note-size" data-testid="note-size">
          {wordsLabel(words)}
          {checks && <span data-testid="note-checks"> · {tasksLabel(checks)}</span>}
        </div>
      )}
      {study && (
        <div
          className="study-badge"
          data-testid="study-badge"
          data-status={study.status}
          title={badgeTitle(study)}
        >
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
  highlighted?: boolean
  /** Cor do bloco, para nota sem cor; o canvas decide se aparece (preferência "cor do bloco"). */
  tint?: string | null
  onOpen: () => void
}

/** Letra que identifica a nota no zoom de mapa, quando ela não tem ícone. */
const initialOf = (title: string) => Array.from(title.trim())[0]?.toLocaleUpperCase('pt') ?? '?'

/**
 * Cartão visto de longe: só ícone e título, em letra que cresce com o afastamento (--far-title, posto
 * uma vez no canvas) e com a cor ocupando o cartão inteiro, para reconhecer cada caixa sem aproximar.
 * No zoom de mapa o título some e fica um sinal grande: o ícone ou a inicial.
 */
export function FarNoteCard({
  title,
  color,
  icon,
  highlighted = false,
  tint = null,
  onOpen
}: FarNoteCardProps): React.JSX.Element {
  const style: Record<string, string> = {}
  if (color) style['--note-color'] = NOTE_COLOR_CSS[color]
  if (tint) style['--note-tint'] = tint
  return (
    <div
      className={highlighted ? 'note-card far highlighted' : 'note-card far'}
      data-testid="note-card"
      data-color={color ?? undefined}
      data-tint={tint ? '' : undefined}
      style={style as React.CSSProperties}
      onDoubleClick={onOpen}
    >
      {/* Ícone na mesma linha do título: não rouba uma linha das três que cabem. */}
      <span className="far-title">
        {highlighted && <Bell size={14} />}
        {icon && <NoteIconView icon={icon} size={14} />}
        {title || 'Sem título'}
      </span>
      <span className="far-glyph" aria-hidden="true">
        {icon ? <NoteIconView icon={icon} size={14} /> : initialOf(title)}
      </span>
    </div>
  )
}
