// Painel lateral: cabeçalho, barra de conflito e o editor de texto puro.

import {
  Bell,
  CalendarDays,
  Copy,
  CopyPlus,
  History,
  Maximize2,
  Minimize2,
  Tag,
  Trash2,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatDay, isHighlighted } from '../../../core/highlight'
import { hasRichMarkup } from '../../../core/rich'
import type { NoteColor, NoteIcon } from '../../../core/style'
import { HighlightDateField } from '../components/HighlightDateField'
import { TagEditor } from '../components/TagEditor'
import { RichText } from '../rich/RichText'
import type { ConflictChoice, PanelState, PanelStatus } from '../store/panel'
import { NOTE_COLOR_CSS, NoteIconView, wordsLabel } from '../style'

export interface EditorProps {
  value: string
  /** Muda quando o texto vem de fora: o editor troca o conteúdo inteiro. */
  revision: number
  onChange: (text: string) => void
  onSave: () => void
  /** Falso numa nota nova: o cursor fica no campo de título. */
  autoFocus: boolean
  /** Leitor da revisão: mostra o texto sem permitir editar. */
  readOnly?: boolean
}

export type EditorComponent = (props: EditorProps) => React.JSX.Element

export interface SidePanelProps {
  panel: PanelState
  title: string
  icon: NoteIcon | null
  color: NoteColor | null
  /** Dia a partir do qual a nota fica em destaque; null = sem data. */
  highlightDate: string | null
  today: string
  maximized: boolean
  Editor: EditorComponent
  onChange: (text: string) => void
  onSave: () => void
  onClose: () => void
  onCopy: () => void
  onResolve: (choice: ConflictChoice) => void
  onToggleMaximize: () => void
  /** Título fica no metadado (não no .txt). */
  onRename: (title: string) => void
  onDelete: () => void
  onHighlightChange: (date: string | null) => void
  onHighlightDismiss: () => void
  /** Tags da nota (metadado) e as já usadas na pasta, para sugerir. */
  tags?: string[]
  knownTags?: string[]
  onTagsChange?: (tags: string[]) => void
  /** Abre o histórico de versões do texto. */
  onHistory?: () => void
  onDuplicate?: () => void
  /** Caixinha de uma tarefa marcada na visão formatada. */
  onToggleTask?: (index: number) => void
}

/** Como o texto aparece no painel: formatado (só leitura) ou cru, no editor. */
export type PanelView = 'visual' | 'raw'

function HighlightRow({
  date,
  today,
  onChange,
  onDismiss
}: {
  date: string | null
  today: string
  onChange: (date: string | null) => void
  onDismiss: () => void
}): React.JSX.Element {
  const active = date !== null && isHighlighted({ highlightDate: date }, today)
  return (
    <div
      className="panel-highlight"
      data-testid="panel-highlight"
      data-active={active || undefined}
    >
      <Bell size={14} />
      <span>{active ? `Em destaque desde ${formatDay(date)}` : 'Destacar a partir de'}</span>
      <HighlightDateField date={date} removable={!active} onChange={onChange} />
      {active && (
        <button type="button" onClick={onDismiss}>
          Dispensar
        </button>
      )}
    </div>
  )
}

function TitleField({
  title,
  autoFocus,
  onRename
}: {
  title: string
  autoFocus: boolean
  onRename: (title: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(title)
  const [lastTitle, setLastTitle] = useState(title)
  if (title !== lastTitle) {
    // Renomeada por fora (outra máquina): mostra o título novo.
    setLastTitle(title)
    setDraft(title)
  }
  const input = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)

  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus])

  return (
    <input
      ref={input}
      className="panel-title"
      aria-label="Título"
      placeholder="Sem título"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (cancelled.current) {
          cancelled.current = false
          setDraft(title)
          return
        }
        if (draft.trim() !== title) onRename(draft.trim())
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          cancelled.current = true
          e.currentTarget.blur()
        }
      }}
    />
  )
}

const STATUS_LABEL: Record<PanelStatus, string> = {
  loading: 'Abrindo…',
  saved: 'Salvo',
  dirty: 'Não salvo',
  saving: 'Salvando…',
  error: 'Erro ao salvar',
  conflict: 'Conflito'
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

export function SidePanel({
  panel,
  title,
  icon,
  color,
  highlightDate,
  today,
  maximized,
  Editor,
  onChange,
  onSave,
  onClose,
  onCopy,
  onResolve,
  onToggleMaximize,
  onRename,
  onDelete,
  onHighlightChange,
  onHighlightDismiss,
  tags = [],
  knownTags = [],
  onTagsChange,
  onHistory,
  onDuplicate,
  onToggleTask
}: SidePanelProps): React.JSX.Element {
  // A visão é decidida uma vez, quando o texto chega: nota com formatação abre formatada; nota em
  // texto puro (e nota nova) abre no editor, como sempre. Depois disso só o usuário troca: digitar
  // um `#` no editor não pode virar a tela no meio da frase.
  const [view, setView] = useState<PanelView | null>(null)
  if (view === null && panel.status !== 'loading') {
    setView(!panel.focusTitle && hasRichMarkup(panel.text) ? 'visual' : 'raw')
  }
  const visual = view === 'visual'
  const latestView = useRef(view)
  useEffect(() => {
    latestView.current = view
  })
  useEffect(() => {
    // Ctrl+E alterna Visual/Texto, de qualquer lugar do painel.
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'e') return
      if (latestView.current === null) return
      e.preventDefault()
      setView(latestView.current === 'visual' ? 'raw' : 'visual')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // A linha da data só ocupa espaço do editor se a nota tem data ou se foi pedida.
  const [askingDate, setAskingDate] = useState(false)
  // O mesmo para as tags: a linha aparece se a nota tem alguma ou se o botão foi clicado.
  const [askingTags, setAskingTags] = useState(false)
  const showTags = onTagsChange !== undefined && (askingTags || tags.length > 0)
  return (
    <aside
      className="side-panel"
      data-testid="side-panel"
      style={color ? ({ '--note-color': NOTE_COLOR_CSS[color] } as React.CSSProperties) : undefined}
    >
      <header className="panel-header">
        {icon && <NoteIconView icon={icon} size={16} />}
        <TitleField title={title} autoFocus={panel.focusTitle} onRename={onRename} />
        <button
          type="button"
          title="Data de destaque da nota"
          aria-label="Data de destaque da nota"
          aria-expanded={askingDate || highlightDate !== null}
          disabled={highlightDate !== null}
          onClick={() => setAskingDate(!askingDate)}
        >
          <CalendarDays size={15} />
        </button>
        {onTagsChange && (
          <button
            type="button"
            title="Tags da nota"
            aria-label="Tags da nota"
            aria-expanded={showTags}
            disabled={tags.length > 0}
            onClick={() => setAskingTags(!askingTags)}
          >
            <Tag size={15} />
          </button>
        )}
        {onHistory && (
          <button
            type="button"
            title="Histórico de versões do texto"
            aria-label="Histórico de versões"
            onClick={onHistory}
          >
            <History size={15} />
          </button>
        )}
        {onDuplicate && (
          <button
            type="button"
            title="Duplicar nota (Ctrl+D)"
            aria-label="Duplicar nota"
            onClick={onDuplicate}
          >
            <CopyPlus size={15} />
          </button>
        )}
        <button
          type="button"
          title="Copiar tudo (Ctrl+Shift+C)"
          aria-label="Copiar"
          onClick={onCopy}
        >
          <Copy size={15} />
        </button>
        <button
          type="button"
          title={maximized ? 'Restaurar' : 'Maximizar'}
          aria-label={maximized ? 'Restaurar' : 'Maximizar'}
          onClick={onToggleMaximize}
        >
          {maximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button
          type="button"
          title="Excluir nota (vai para a lixeira)"
          aria-label="Excluir nota"
          onClick={onDelete}
        >
          <Trash2 size={15} />
        </button>
        <button type="button" title="Fechar (Esc)" aria-label="Fechar" onClick={onClose}>
          <X size={15} />
        </button>
      </header>
      <div className="panel-meta">
        <span className="panel-words" data-testid="panel-words">
          {wordsLabel(countWords(panel.text))}
        </span>
        <span className={`panel-status ${panel.status}`} data-testid="panel-status">
          {STATUS_LABEL[panel.status]}
        </span>
        <span className="panel-view" role="group" aria-label="Como mostrar o texto">
          <button
            type="button"
            aria-pressed={visual}
            title="Texto formatado: títulos, listas, tabelas e fórmulas (Ctrl+E)"
            onClick={() => setView('visual')}
          >
            Visual
          </button>
          <button
            type="button"
            aria-pressed={!visual}
            title="Texto cru do arquivo, para editar (Ctrl+E)"
            onClick={() => setView('raw')}
          >
            Texto
          </button>
        </span>
      </div>
      {(askingDate || highlightDate !== null) && (
        <HighlightRow
          date={highlightDate}
          today={today}
          onChange={onHighlightChange}
          onDismiss={onHighlightDismiss}
        />
      )}
      {showTags && (
        <div className="panel-tags" data-testid="panel-tags">
          <Tag size={14} />
          <TagEditor
            tags={tags}
            known={knownTags}
            onChange={onTagsChange}
            autoFocus={askingTags && tags.length === 0}
          />
        </div>
      )}
      {panel.status === 'conflict' && (
        <div className="panel-conflict" role="alert">
          {panel.conflict ? (
            <>
              <span>Este arquivo mudou fora do app enquanto você editava.</span>
              <button type="button" onClick={() => onResolve('disk')}>
                Usar a versão do disco
              </button>
              <button type="button" onClick={() => onResolve('mine')}>
                Manter a minha
              </button>
              <button type="button" onClick={() => onResolve('copy')}>
                Salvar a minha como cópia
              </button>
            </>
          ) : (
            <>
              <span>O arquivo foi apagado fora do app. Seu texto ainda está aqui.</span>
              <button type="button" onClick={() => onResolve('mine')}>
                Recriar com o meu texto
              </button>
              <button type="button" onClick={() => onResolve('disk')}>
                Descartar
              </button>
            </>
          )}
        </div>
      )}
      <div className="panel-editor">
        {panel.status !== 'loading' &&
          (visual ? (
            <div className="panel-visual" data-testid="panel-visual" tabIndex={0}>
              {panel.text.trim() === '' ? (
                <p className="panel-visual-empty">
                  Nota vazia. Passe para <strong>Texto</strong> para escrever.
                </p>
              ) : (
                <RichText source={panel.text} cloze="show" onToggleTask={onToggleTask} />
              )}
            </div>
          ) : (
            <Editor
              value={panel.text}
              revision={panel.revision}
              onChange={onChange}
              onSave={onSave}
              autoFocus={!panel.focusTitle}
            />
          ))}
      </div>
    </aside>
  )
}
