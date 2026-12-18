import { Undo2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { RATING_LABELS, type Rating } from '../../core/model'
import { RichInline, RichText, hasInlineMath } from '../../renderer/src/rich/RichText'
import type { CardView, Engine } from '../engine/engine'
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
  const [, refresh] = useState(0)

  const queue = engine.queue(blockIds)
  const current = queue[0]?.noteId

  async function answer(noteId: string, rating: Rating, durationMs: number) {
    await engine.answer(noteId, rating, durationMs)
    setDone((n) => n + 1)
  }

  async function undo() {
    if (await engine.undo()) {
      setDone((n) => Math.max(0, n - 1))
      refresh((n) => n + 1)
    }
  }

  if (!current) {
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
      {/* Um card por vez, com a chave do card: a resposta escondida e o relógio recomeçam sozinhos. */}
      <Card
        key={current}
        view={engine.card(current)}
        onAnswer={(rating, durationMs) => answer(current, rating, durationMs)}
      />
    </main>
  )
}

interface CardProps {
  view: CardView
  onAnswer: (rating: Rating, durationMs: number) => Promise<void>
}

function Card({ view, onAnswer }: CardProps): React.JSX.Element {
  const [revealed, setRevealed] = useState(false)
  const [shownAt] = useState(() => Date.now())

  // Teclado (testes e iPad com teclado): espaço revela, 1 a 4 respondem.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === ' ' && !revealed) {
        e.preventDefault()
        setRevealed(true)
      } else if (/^[1-4]$/.test(e.key) && revealed && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        void onAnswer(Number(e.key) as Rating, Date.now() - shownAt)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, onAnswer, shownAt])

  const hasBack = view.front === null || view.back.trim() !== ''

  return (
    <>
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
              onClick={() => void onAnswer(rating, Date.now() - shownAt)}
            >
              {RATING_LABELS[rating]}
              <small>{view.preview.find((p) => p.rating === rating)?.label}</small>
            </button>
          ))}
        </div>
      )}
    </>
  )
}
