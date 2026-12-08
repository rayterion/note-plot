import { useEffect, useRef, useState } from 'react'
import type { Range } from '../../../core/fold'
import type { Id } from '../../../core/model'
import type { SearchResult } from '../../../core/search'
import type { SemanticStatus } from '../../../core/semantic'

const MAX_LISTED = 20

export function Highlighted({
  text,
  ranges
}: {
  text: string
  ranges: Range[]
}): React.JSX.Element {
  const parts: React.ReactNode[] = []
  let cursor = 0
  ranges.forEach(([start, end], i) => {
    if (start > cursor) parts.push(text.slice(cursor, start))
    parts.push(<mark key={i}>{text.slice(start, end)}</mark>)
    cursor = end
  })
  if (cursor < text.length) parts.push(text.slice(cursor))
  return <>{parts}</>
}

function semanticMessage(s: SemanticStatus): string | null {
  switch (s.state) {
    case 'loading-model':
      return `Busca por significado: baixando/carregando o modelo… ${Math.round(s.progress * 100)}%`
    case 'indexing':
      return `Busca por significado: indexando ${s.done}/${s.total}`
    case 'unavailable':
      return `Busca por significado indisponível (${s.reason}). A busca por texto continua.`
    default:
      return null
  }
}

interface SearchBarProps {
  query: string
  results: SearchResult[] | null
  /** Total de notas que casam (pode ser maior que a lista). */
  total?: number
  warnings: string[]
  semantic: SemanticStatus
  onQueryChange: (query: string) => void
  onPick: (noteId: Id) => void
  /** Ctrl+Enter: copia o conteúdo sem abrir a nota. */
  onCopy: (noteId: Id) => void
  onClear: () => void
}

export function SearchBar({
  query,
  results,
  total,
  warnings,
  semantic,
  onQueryChange,
  onPick,
  onCopy,
  onClear
}: SearchBarProps): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(true)
  const listed = results?.slice(0, MAX_LISTED) ?? []

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'f')) {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function pick(noteId: Id) {
    onPick(noteId)
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => Math.min(i + 1, listed.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      const chosen = listed[active] ?? listed[0]
      if (!chosen) return
      if (e.ctrlKey || e.metaKey) onCopy(chosen.noteId)
      else pick(chosen.noteId)
    } else if (e.key === 'Escape') {
      onClear()
      input.current?.blur()
    }
  }

  const showList = open && results !== null
  const count = total ?? results?.length ?? 0
  const status = semanticMessage(semantic)

  return (
    <div className="search">
      <input
        ref={input}
        type="search"
        className="search-input"
        placeholder="Buscar…  cat:  área:  tag:  data:  ligada:   (Ctrl+K)"
        value={query}
        onChange={(e) => {
          setActive(0)
          setOpen(true)
          onQueryChange(e.target.value)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        aria-controls="search-results"
        aria-expanded={showList}
      />
      {status && (
        <div
          className={semantic.state === 'unavailable' ? 'semantic-status off' : 'semantic-status'}
          data-testid="semantic-status"
        >
          {status}
        </div>
      )}
      {showList && (
        <div className="search-panel">
          {warnings.map((w) => (
            <div key={w} className="search-warning">
              {w}
            </div>
          ))}
          <div className="search-count">
            {count === 0 ? 'Nada encontrado' : `${count} ${count === 1 ? 'nota' : 'notas'}`}
            {count > listed.length && ` (mostrando ${listed.length})`}
          </div>
          <ul id="search-results" role="listbox" className="search-results">
            {listed.map((r, i) => (
              <li
                key={r.noteId}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'search-result active' : 'search-result'}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r.noteId)}
              >
                <div className="search-result-head">
                  <span className="search-result-title">
                    {r.title ? (
                      <Highlighted text={r.title} ranges={r.titleHighlights} />
                    ) : (
                      'Sem título'
                    )}
                  </span>
                  <span className="search-chips">
                    {r.match === 'semantic' && (
                      <span className="search-chip meaning">por significado</span>
                    )}
                    <span className={r.categoryName ? 'search-chip' : 'search-chip none'}>
                      {r.categoryName ?? 'sem categoria'}
                    </span>
                  </span>
                </div>
                {r.snippet && (
                  <div className="search-result-snippet">
                    <Highlighted text={r.snippet} ranges={r.snippetHighlights} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
