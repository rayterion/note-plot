import type { Space } from '../../../core/model'

interface TabBarProps {
  tab: Space
  /** Pendentes na aba Estudos (atrasadas + hoje + novas). */
  pending: number
  /** Notas em destaque hoje em cada aba: a outra aba não está à vista. */
  highlighted?: Record<Space, number>
  onChange: (tab: Space) => void
}

function HighlightDot({ count }: { count: number }): React.JSX.Element | null {
  if (count === 0) return null
  const label = `${count} em destaque`
  return <span className="tab-highlight" role="img" aria-label={label} title={label} />
}

export function TabBar({
  tab,
  pending,
  highlighted = { notes: 0, study: 0 },
  onChange
}: TabBarProps): React.JSX.Element {
  return (
    <div className="tab-bar" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'notes'}
        onClick={() => onChange('notes')}
      >
        Notas
        <HighlightDot count={highlighted.notes} />
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'study'}
        onClick={() => onChange('study')}
      >
        Estudos
        {pending > 0 && <span className="tab-count">{pending}</span>}
        <HighlightDot count={highlighted.study} />
      </button>
    </div>
  )
}
