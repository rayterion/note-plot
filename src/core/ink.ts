// Tinta da memória: o cartão da aba Estudos desbota conforme a chance de lembrar cai.
// Só exibição: é calculada do histórico a cada pedido e nunca é gravada nem muda o agendamento.

import type { Scheduler } from './ports'
import type { StudySettings } from './model'
import type { StudyCard } from './study'

/** 4 = tinta inteira, 0 = quase apagada. */
export type InkLevel = 0 | 1 | 2 | 3 | 4

/** Na ordem dos níveis. Também são os valores do filtro `memoria:`. */
export const INK_NAMES = ['apagada', 'fraca', 'desbotando', 'boa', 'firme'] as const

/** Nível máximo depois de "Errei": logo depois de qualquer revisão, r volta a 1. */
const AFTER_WRONG: InkLevel = 1

/** Evita que 0,9 − 0,05 ≠ 0,85 jogue um card da borda para a faixa errada. */
const round = (n: number) => Math.round(n * 10_000) / 10_000

/**
 * Limites de r para os níveis 4, 3, 2 e 1, relativos à retenção desejada: r = ρ é quando o card
 * vence. As faixas são estreitas porque a curva do FSRS tem cauda longa (ver docs/PLANO-TINTA.md).
 */
export function inkThresholds(retention: number): [number, number, number, number] {
  return [
    round((1 + retention) / 2),
    round(retention),
    round(retention - 0.05),
    round(retention - 0.15)
  ]
}

export function inkLevel(r: number, retention: number): InkLevel {
  const [firm, good, fading, weak] = inkThresholds(retention)
  if (r >= firm) return 4
  if (r >= good) return 3
  if (r >= fading) return 2
  return r >= weak ? 1 : 0
}

/** null = sem tinta: card novo ainda não tem memória, e pausado saiu do sistema. */
export function cardInk(
  card: StudyCard,
  now: Date,
  settings: StudySettings,
  scheduler: Scheduler
): InkLevel | null {
  if (card.meta.suspended || card.state.phase === 'new') return null
  const level = inkLevel(scheduler.retrievability(card.state, now), settings.retention)
  // Olha a nota, não a fase: sem passos de aprendizado (decisão 49), errar não muda a fase.
  const wrong = card.lastReview?.rating === 1
  return wrong ? (Math.min(level, AFTER_WRONG) as InkLevel) : level
}

/** "Apagando": os níveis fraca e apagada. */
const FADING_MAX: InkLevel = 1

export function countFading(levels: Record<string, InkLevel>): number {
  return Object.values(levels).filter((l) => l <= FADING_MAX).length
}

/** A busca que acende os cards apagando (o clique em "N apagando", no painel de estudos). */
export const FADING_QUERY = `memoria:${INK_NAMES[0]} memoria:${INK_NAMES[1]}`
