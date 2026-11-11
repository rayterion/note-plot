// Campo de tags (painel lateral e menu da nota): etiquetas com × e um campo para digitar a próxima.

import { X } from 'lucide-react'
import { useState } from 'react'
import { normalizeTags, parseTagInput, suggestTags } from '../../../core/tags'

export interface TagEditorProps {
  tags: string[]
  /** Tags em uso na pasta, da mais usada para a menos usada: viram sugestões. */
  known: string[]
  onChange: (tags: string[]) => void
  autoFocus?: boolean
}

export function TagEditor({
  tags,
  known,
  onChange,
  autoFocus = false
}: TagEditorProps): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const [focused, setFocused] = useState(false)

  function add(raw: string): void {
    const next = normalizeTags([...tags, ...parseTagInput(raw)])
    setDraft('')
    if (next.length !== tags.length) onChange(next)
  }

  const remove = (tag: string) => onChange(tags.filter((t) => t !== tag))
  const suggestions = focused || draft ? suggestTags(known, tags, draft, 6) : []

  return (
    <div className="tag-editor" data-testid="tag-editor">
      <div className="tag-row">
        {tags.map((tag) => (
          <span key={tag} className="tag-chip" data-testid="tag-chip">
            #{tag}
            <button
              type="button"
              aria-label={`Remover a tag ${tag}`}
              title="Remover"
              onClick={() => remove(tag)}
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          className="tag-input"
          aria-label="Nova tag"
          placeholder={tags.length === 0 ? 'Adicionar tag…' : 'Outra tag…'}
          value={draft}
          autoFocus={autoFocus}
          onChange={(e) => {
            const value = e.target.value
            // Vírgula, ponto e vírgula ou espaço fecham a tag que estava sendo digitada.
            if (/[\s,;]$/.test(value)) add(value)
            else setDraft(value)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false)
            if (draft.trim()) add(draft)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (draft.trim()) add(draft)
            } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
              e.preventDefault()
              remove(tags.at(-1)!)
            } else if (e.key === 'Escape' && draft !== '') {
              // Limpa o rascunho sem fechar o painel ou o menu.
              e.preventDefault()
              e.stopPropagation()
              setDraft('')
            }
          }}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="tag-suggestions" data-testid="tag-suggestions">
          {suggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              // mousedown: o clique viria depois do blur do campo, que gravaria o rascunho.
              onMouseDown={(e) => {
                e.preventDefault()
                setDraft('')
                onChange(normalizeTags([...tags, tag]))
              }}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
