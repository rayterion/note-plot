// FSRS (o algoritmo atual do Anki) via ts-fsrs, atrás da interface Scheduler do núcleo.
// Fuzz desligado: o mesmo histórico precisa dar o mesmo estado no Windows e no Ubuntu.

import { createEmptyCard, fsrs, generatorParameters, State, type Card, type FSRS } from 'ts-fsrs'
import type { CardPhase, CardState, Rating } from '../../core/model'
import type { Scheduler } from '../../core/ports'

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
    this.f = fsrs(generatorParameters({ request_retention: retention, enable_fuzz: false }))
  }

  empty(now: Date): CardState {
    return fromCard(createEmptyCard(now))
  }

  next(state: CardState, rating: Rating, now: Date): CardState {
    return fromCard(this.f.next(toCard(state), now, rating as never).card)
  }

  retrievability(state: CardState, now: Date): number {
    if (state.phase === 'new') return 0
    return Number(this.f.retrievability(toCard(state), now))
  }
}
