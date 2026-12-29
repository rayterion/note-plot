// Sessão de revisão: frente (título) → resposta (conteúdo no leitor) → Errei / Difícil / Bom / Fácil.
// Com `---` ou lacunas no texto, a frente ganha a pergunta (ver core/card.ts).

import {
  Check,
  Copy,
  Eye,
  FileText,
  PauseCircle,
  Pencil,
  SkipForward,
  Timer,
  Undo2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cardFaces, cardSources } from '../../../core/card'
import { RichInline, RichText, hasInlineMath } from '../rich/RichText'
import { RATING_LABELS, type Rating } from '../../../core/model'
import type { EditorComponent } from '../panel/SidePanel'
import type { ReviewState } from '../store/study'
import { ProgressRing } from './ProgressRing'
import { formatClock, timerState, type TimerState } from './timer'
import type { TimerPrefs } from './timerPrefs'

export interface ReviewSessionProps {
  review: ReviewState
  title: string
  /** Leitor só de leitura (o mesmo editor do painel). */
  Reader: EditorComponent
  onReveal: () => void
  onAnswer: (rating: Rating) => void
  onUndo: () => void
  onBury: () => void
  onSuspend: () => void
  onEdit: () => void
  onCopy: () => void
  onClose: () => void
  /** Seletor das seções (blocos), para trocar o recorte a qualquer momento. */
  sections?: React.ReactNode
  /** Cronômetro da frente (preferência desta máquina); ausente ou desligado = sem cronômetro. */
  timer?: TimerPrefs
}

/** Quanto o relógio da tela se atualiza: folga bastante para o segundo nunca pular. */
const TICK_MS = 250

/**
 * Contagem regressiva a partir de `shownAt` (quando o card apareceu): card novo, contagem nova,
 * sem precisar zerar nada. null = parado (desligado, sem card ou resposta já à mostra).
 */
function useCountdown(seconds: number | null, shownAt: number): TimerState | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (seconds === null) return
    const id = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(id)
  }, [seconds, shownAt])
  // Um `now` velho (de antes do card) dá tempo negativo, que timerState trata como zero decorrido.
  return seconds === null ? null : timerState(seconds, now - shownAt)
}

const ANSWERS: { rating: Rating; label: string }[] = ([1, 2, 3, 4] as const).map((rating) => ({
  rating,
  label: RATING_LABELS[rating]
}))

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('input, textarea, [contenteditable="true"]') !== null
  )
}

export function ReviewSession(props: ReviewSessionProps): React.JSX.Element {
  const {
    review,
    title,
    Reader,
    onReveal,
    onAnswer,
    onUndo,
    onBury,
    onSuspend,
    onEdit,
    onCopy,
    onClose,
    sections,
    timer
  } = props
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const p = latest.current
      if (e.key === 'Escape') {
        e.preventDefault()
        p.onClose()
        return
      }
      if (isTyping(e.target)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        p.onUndo()
      } else if (e.key === ' ' && p.review.current && !p.review.revealed) {
        e.preventDefault()
        p.onReveal()
      } else if (/^[1-4]$/.test(e.key) && p.review.revealed && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        p.onAnswer(Number(e.key) as Rating)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const current = review.current
  const text = current?.text
  const faces = useMemo(() => (text === undefined ? null : cardFaces(text)), [text])
  const sources = useMemo(() => (text === undefined ? null : cardSources(text)), [text])
  // Card só de lacunas: a resposta é a própria frente preenchida, sem verso para o leitor.
  const hasBack = faces !== null && (faces.front === null || faces.back.trim() !== '')
  // Texto cru em vez do card formatado: para quando algo não desenha direito.
  const [raw, setRaw] = useState(false)
  const countdown = useCountdown(
    timer?.enabled && current && !review.revealed ? timer.seconds : null,
    review.shownAt
  )
  const expired = countdown?.phase === 'expired'
  const total = review.done + review.remaining
  return (
    <section className="review-session" data-testid="review-session" aria-label="Revisão">
      <header className="review-header">
        <span data-testid="review-progress">
          {review.done} {review.done === 1 ? 'revisada' : 'revisadas'} · faltam {review.remaining}
        </span>
        {countdown && (
          <span
            className={`review-timer review-timer-${countdown.phase}`}
            data-testid="review-timer"
            data-phase={countdown.phase}
            title="Tempo para pensar antes de ver a resposta"
          >
            <Timer size={14} aria-hidden /> {formatClock(countdown.remaining)}
          </span>
        )}
        <div className="review-tools">
          <button type="button" onClick={onUndo} title="Desfazer a última resposta (Ctrl+Z)">
            <Undo2 size={15} /> Desfazer
          </button>
          {current && (
            <>
              <button type="button" onClick={onBury} title="Tira da fila até amanhã">
                <SkipForward size={15} /> Adiar para amanhã
              </button>
              <button type="button" onClick={onSuspend} title="Tira da fila até reativar">
                <PauseCircle size={15} /> Pausar
              </button>
              <button
                type="button"
                aria-pressed={raw}
                title={
                  raw
                    ? 'Voltar a mostrar o card formatado'
                    : 'Mostrar o texto cru do card, sem formatação nem fórmulas'
                }
                onClick={() => setRaw(!raw)}
              >
                {raw ? <Eye size={15} /> : <FileText size={15} />} {raw ? 'Visual' : 'Texto'}
              </button>
              <button type="button" onClick={onEdit}>
                <Pencil size={15} /> Editar
              </button>
              <button type="button" onClick={onCopy}>
                <Copy size={15} /> Copiar
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Encerrar (Esc)"
            aria-label="Encerrar revisão"
          >
            <X size={15} />
          </button>
        </div>
        <div
          className="review-bar"
          role="progressbar"
          aria-label="Progresso da revisão"
          aria-valuemin={0}
          aria-valuenow={review.done}
          aria-valuemax={total}
        >
          <span style={{ transform: `scaleX(${total > 0 ? review.done / total : 1})` }} />
        </div>
      </header>
      {sections && <div className="review-sections">{sections}</div>}

      {current ? (
        // Card novo, palco novo: a chave refaz a entrada (e só ela; revelar não mexe na pergunta).
        <div className="review-card" key={`${current.noteId}:${review.shownAt}`}>
          <h1 className="review-front">
            {title ? (
              hasInlineMath(title) && !raw ? (
                <RichInline source={title} />
              ) : (
                title
              )
            ) : (
              'Sem título'
            )}
          </h1>
          {current.badge?.changed && (
            <p className="review-changed">Esta nota mudou desde a última revisão.</p>
          )}
          {faces?.front != null &&
            (raw ? (
              <pre
                className="review-question"
                data-testid="review-question"
                data-revealed={review.revealed || undefined}
              >
                {review.revealed ? (faces.frontRevealed ?? faces.front) : faces.front}
              </pre>
            ) : (
              <div className="review-question" data-revealed={review.revealed || undefined}>
                <RichText
                  testId="review-question"
                  source={sources?.front ?? ''}
                  cloze={review.revealed ? 'show' : 'hide'}
                />
              </div>
            ))}
          {!review.revealed ? (
            <>
              {expired && (
                <div className="review-timeout" role="alert">
                  <span>Tempo esgotado! Recomendamos ver a resposta e seguir em frente.</span>
                  <button type="button" onClick={onReveal}>
                    Ver a resposta
                  </button>
                </div>
              )}
              <button
                type="button"
                className={`review-reveal${expired ? ' review-reveal-urge' : ''}`}
                onClick={onReveal}
              >
                Mostrar resposta <kbd>Espaço</kbd>
              </button>
            </>
          ) : (
            <div className="review-unfold">
              {hasBack &&
                (raw ? (
                  <div className="review-back">
                    <Reader
                      value={faces.back}
                      revision={0}
                      onChange={() => {}}
                      onSave={() => {}}
                      autoFocus={false}
                    />
                  </div>
                ) : (
                  <div className="review-back review-back-visual">
                    <RichText testId="review-answer" source={sources?.back ?? ''} cloze="show" />
                  </div>
                ))}
              <div className="review-answers">
                {ANSWERS.map(({ rating, label }) => (
                  <button
                    key={rating}
                    type="button"
                    className={`answer answer-${rating}`}
                    onClick={() => onAnswer(rating)}
                    title={`Tecla ${rating}`}
                    data-key={rating}
                  >
                    {label}
                    <small>{current.preview.find((p) => p.rating === rating)?.label}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="review-done">
          {review.done > 0 && (
            <ProgressRing
              done={1}
              total={1}
              size={132}
              sweep
              label={`${review.done} ${review.done === 1 ? 'revisão feita' : 'revisões feitas'}`}
            >
              <Check size={46} strokeWidth={2.4} />
            </ProgressRing>
          )}
          <h1>Tudo revisado por agora!</h1>
          {review.blockIds && <p>Nada mais nestas seções. Escolha outras acima para continuar.</p>}
          <p>
            {review.done} {review.done === 1 ? 'revisão' : 'revisões'} nesta sessão.
          </p>
          <button type="button" className="primary" onClick={onClose}>
            Voltar ao canvas
          </button>
        </div>
      )}
    </section>
  )
}
