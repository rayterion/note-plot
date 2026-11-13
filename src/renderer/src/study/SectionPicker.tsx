// Seletor das seções (blocos de Estudos) a revisar: no painel de estudos e no topo da sessão.
// Nenhuma escolhida = todas. Um clique a partir de "Todas" escolhe só aquela seção.

import type { Block, Id } from '../../../core/model'
import { NO_BLOCK } from '../../../core/study'

export interface SectionOption {
  id: Id
  name: string
  /** Quanto a seção tem para revisar agora. */
  count: number
}

export function toggleSection(selected: Id[] | null, id: Id): Id[] | null {
  if (!selected) return [id]
  if (!selected.includes(id)) return [...selected, id]
  const rest = selected.filter((s) => s !== id)
  return rest.length > 0 ? rest : null
}

const byName = (a: Block, b: Block) =>
  a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) || a.id.localeCompare(b.id)

/** Blocos de Estudos por nome e, no fim, "Sem bloco" (se há cards soltos ou está escolhido). */
export function sectionOptions(
  blocks: Record<Id, Block>,
  counts: Record<Id, number>,
  selected: Id[] | null
): SectionOption[] {
  const options = Object.values(blocks)
    .filter((b) => b.space === 'study')
    .sort(byName)
    .map((b) => ({ id: b.id, name: b.name, count: counts[b.id] ?? 0 }))
  if (counts[NO_BLOCK] !== undefined || selected?.includes(NO_BLOCK)) {
    options.push({ id: NO_BLOCK, name: 'Sem bloco', count: counts[NO_BLOCK] ?? 0 })
  }
  return options
}

interface SectionPickerProps {
  options: SectionOption[]
  selected: Id[] | null
  onChange: (selected: Id[] | null) => void
  className?: string
}

export function SectionPicker({
  options,
  selected,
  onChange,
  className
}: SectionPickerProps): React.JSX.Element | null {
  // Sem nenhum bloco, só haveria "Sem bloco": é o mesmo que "Todas".
  if (!options.some((o) => o.id !== NO_BLOCK)) return null
  // O botão não fica com o foco: Espaço e 1–4 continuam valendo para a sessão.
  const pick = (e: React.MouseEvent<HTMLButtonElement>, next: Id[] | null) => {
    e.currentTarget.blur()
    onChange(next)
  }
  return (
    <div
      className={`section-picker${className ? ` ${className}` : ''}`}
      role="group"
      aria-label="Seções para revisar"
    >
      <button
        type="button"
        className="section-chip"
        aria-pressed={selected === null}
        onClick={(e) => pick(e, null)}
      >
        Todas
      </button>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className="section-chip"
          aria-pressed={selected?.includes(o.id) ?? false}
          data-empty={o.count === 0 || undefined}
          title={`${o.name}: ${o.count} para revisar agora`}
          onClick={(e) => pick(e, toggleSection(selected, o.id))}
        >
          <span className="section-name">{o.name}</span>
          <span className="section-count">{o.count}</span>
        </button>
      ))}
    </div>
  )
}
