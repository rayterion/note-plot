// Campo da data de destaque (menu da nota e painel lateral).

import { X } from 'lucide-react'
import { useState } from 'react'

/**
 * Digitar o ano passa por datas válidas (0002, 0020, 0202…), que destacariam a nota na hora.
 * Nada antes disto é gravado: o campo guarda o rascunho até o ano ficar completo.
 */
const FIRST_DAY = '1000-01-01'

export interface HighlightDateFieldProps {
  date: string | null
  /** Falso quando quem usa oferece outro jeito de tirar a data (o "Dispensar" do painel). */
  removable?: boolean
  onChange: (date: string | null) => void
}

export function HighlightDateField({
  date,
  removable = true,
  onChange
}: HighlightDateFieldProps): React.JSX.Element {
  const [draft, setDraft] = useState(date ?? '')
  const [lastDate, setLastDate] = useState(date)
  if (date !== lastDate) {
    // Mudou por fora (dispensada, outra máquina): mostra a data nova.
    setLastDate(date)
    setDraft(date ?? '')
  }

  return (
    <span className="highlight-date">
      <input
        type="date"
        aria-label="Data de destaque"
        value={draft}
        onChange={(e) => {
          const value = e.target.value
          setDraft(value)
          // Vazio = data pela metade, ainda sendo digitada. Tirar a data é com o botão.
          if (value >= FIRST_DAY) onChange(value)
        }}
      />
      {removable && date !== null && (
        <button
          type="button"
          title="Remover data"
          aria-label="Remover data"
          onClick={() => onChange(null)}
        >
          <X size={13} />
        </button>
      )}
    </span>
  )
}
