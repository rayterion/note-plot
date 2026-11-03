// FSRS (o algoritmo atual do Anki) via ts-fsrs, atrás da interface Scheduler do núcleo.
// Fuzz desligado: o mesmo histórico precisa dar o mesmo estado no Windows e no Ubuntu.
//
// Ajustado para memória de longo prazo (ver docs/PROJETO.md, decisão 49):
// - sem passos no mesmo dia (1 min / 10 min): o FSRS agenda em dias desde a primeira resposta;
// - "Errei" volta no dia seguinte (depois de dormir), não dias depois;
// - nenhum intervalo passa de um ano: a nota muda com o tempo e precisa ser revista.

import { createEmptyCard, fsrs, generatorParameters, State, type Card, type FSRS } from 'ts-fsrs'
import type { CardPhase, CardState, Rating } from '../../core/model'
import type { Scheduler } from '../../core/ports'

export const MAX_INTERVAL_DAYS = 365
const DAY_MS = 86_400_000

const PHASE_OF: Record<State, CardPhase> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning'
}

const STATE_OF: Record<CardPhase, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning
}

function fromCard(card: Card): CardState {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    phase: PHASE_OF[card.state],
    lastReview: card.last_review ? card.last_review.toISOString() : null
  }
}

function toCard(s: CardState): Card {
  return {
    ...createEmptyCard(new Date(s.due)),
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: STATE_OF[s.phase],
    last_review: s.lastReview ? new Date(s.lastReview) : undefined
  }
}

export class FsrsScheduler implements Scheduler {
  private readonly f: FSRS

  constructor(retention: number) {
    this.f = fsrs(
      generatorParameters({
        request_retention: retention,
        enable_fuzz: false,
        enable_short_term: false,
        learning_steps: [],
        relearning_steps: [],
        maximum_interval: MAX_INTERVAL_DAYS
      })
    )
  }

  empty(now: Date): CardState {
    return fromCard(createEmptyCard(now))
  }

  next(state: CardState, rating: Rating, now: Date): CardState {
    const next = fromCard(this.f.next(toCard(state), now, rating as never).card)
    if (rating !== 1) return next
    // Esqueceu: revisa amanhã. A estabilidade calculada pelo FSRS fica como está; só a data antecipa.
    const tomorrow = new Date(now.getTime() + DAY_MS)
    return Date.parse(next.due) > tomorrow.getTime()
      ? { ...next, due: tomorrow.toISOString(), scheduledDays: 1 }
      : next
  }

  retrievability(state: CardState, now: Date): number {
    if (state.phase === 'new') return 0
    return Number(this.f.retrievability(toCard(state), now))
  }
}
