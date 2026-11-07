// Barra da seleção na aba Estudos: revisar só os cards vencidos entre os selecionados no canvas.

interface SelectionReviewBarProps {
  /** Cards selecionados (2 ou mais). */
  total: number
  /** Quantos deles estão vencidos. */
  due: number
  onReview: () => void
}

export function SelectionReviewBar({
  total,
  due,
  onReview
}: SelectionReviewBarProps): React.JSX.Element {
  return (
    <div className="selection-review" data-testid="selection-review">
      <button
        type="button"
        disabled={due === 0}
        title="Entram só os vencidos (atrasados e de hoje); novos e agendados ficam de fora"
        onClick={onReview}
      >
        {due === 0 ? 'Nada vencido na seleção' : `Revisar seleção (${due} de ${total})`}
      </button>
    </div>
  )
}
