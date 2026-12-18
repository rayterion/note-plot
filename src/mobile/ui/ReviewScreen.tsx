import { Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RATING_LABELS, type Rating } from '../../core/model'
import { RichInline, RichText, hasInlineMath } from '../../renderer/src/rich/RichText'
import type { Engine } from '../engine/engine'
import { plural } from './messages'

interface ReviewScreenProps {
  engine: Engine
  /** undefined = todas as seções. */
  blockIds?: string[]
  onExit: () => void
}

const RATINGS: Rating[] = [1, 2, 3, 4]

/** Links dos cards abrem no Safari, nunca dentro do app. */
const openLink = (href: string) => void window.open(href, '_blank', 'noopener')

export function ReviewScreen({ engine, blockIds, onExit }: ReviewScreenProps): React.JSX.Element {
  const [done, setDone] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [, refresh] = useState(0)
  const shownAt = useRef(Date.now())

  const queue = engine.queue(blockIds)
  const current = queue[0]?.noteId
  const view = current ? engine.card(current) : null

  // Cada card novo na tela começa com a resposta escondida e o relógio zerado.
  useEffect(() => {
    setRevealed(false)
    shownAt.current = Date.now()
  }, [current])

  const answer = useCallback(
    async (rating: Rating) => {
      if (!current) return
      await engine.answer(current, rating, Date.now() - shownAt.current)
      setDone((n) => n + 1)
    },
    [engine, current]
  )

  const undo = useCallback(async () => {
    if (await engine.undo()) {
      setDone((n) => Math.max(0, n - 1))
      setRevealed(false)
      refresh((n) => n + 1)
    }
  }, [engine])

  // Teclado (testes e iPad com teclado): espaço revela, 1 a 4 respondem.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === ' ' && view && !revealed) {
        e.preventDefault()
        setRevealed(true)
      } else if (/^[1-4]$/.test(e.key) && revealed && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        void answer(Number(e.key) as Rating)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, revealed, answer])

  if (!view) {
    return (
      <main className="screen review-done">
        <h1>Tudo revisado por agora!</h1>
        <p>
          {done === 0
            ? 'Nada para revisar aqui.'
            : `Você revisou ${plural(done, 'card', 'cards')}.`}
        </p>
        <button type="button" className="primary big" onClick={onExit}>
          Voltar
        </button>
      </main>
    )
  }

  const hasBack = view.front === null || view.back.trim() !== ''

  return (
    <main className="screen review">
      <header className="bar">
        <button type="button" className="icon" aria-label="Fechar revisão" onClick={onExit}>
          <X size={22} aria-hidden />
        </button>
        <span className="progress" data-testid="review-progress">
          {done + 1} de {done + queue.length}
        </span>
        <button
          type="button"
          className="icon"
          aria-label="Desfazer"
          disabled={!engine.canUndo()}
          onClick={() => void undo()}
        >
          <Undo2 size={22} aria-hidden />
        </button>
      </header>

      <div
        className="review-card"
        data-testid="review-card"
        onClick={() => !revealed && setRevealed(true)}
      >
        <h1 className="front-title">
          {view.title ? (
            hasInlineMath(view.title) ? (
              <RichInline source={view.title} />
            ) : (
              view.title
            )
          ) : (
            'Sem título'
          )}
        </h1>
        {view.front !== null && (
          <div className="question">
            <RichText source={view.front} cloze={revealed ? 'show' : 'hide'} onLink={openLink} />
          </div>
        )}
        {revealed && hasBack && (
          <div className="answer-text">
            <RichText source={view.back} cloze="show" onLink={openLink} />
          </div>
        )}
      </div>

      {!revealed ? (
        <button type="button" className="primary big reveal" onClick={() => setRevealed(true)}>
          Mostrar resposta
        </button>
      ) : (
        <div className="answers">
          {RATINGS.map((rating) => (
            <button
              key={rating}
              type="button"
              className={`answer answer-${rating}`}
              onClick={() => void answer(rating)}
            >
              {RATING_LABELS[rating]}
              <small>{view.preview.find((p) => p.rating === rating)?.label}</small>
            </button>
          ))}
        </div>
      )}
    </main>
  )
}
