import type { Space } from '../../../core/model'

interface TabBarProps {
  tab: Space
  /** Pendentes na aba Estudos (atrasadas + hoje + novas). */
  pending: number
  onChange: (tab: Space) => void
}

export function TabBar({ tab, pending, onChange }: TabBarProps): React.JSX.Element {
  return (
    <div className="tab-bar" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'notes'}
        onClick={() => onChange('notes')}
      >
        Notas
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'study'}
        onClick={() => onChange('study')}
      >
        Estudos
        {pending > 0 && <span className="tab-count">{pending}</span>}
      </button>
    </div>
  )
}
