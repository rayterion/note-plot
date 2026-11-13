// Revisão espaçada (Fase 7): reprodução do histórico, dia de estudo, fila e estatísticas.
// Funções puras; o algoritmo (FSRS) entra pela interface Scheduler.

import type { CardState, Id, Review, StudyCardMeta, StudySettings } from './model'
import type { Scheduler } from './ports'

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  retention: 0.9,
  dayStartHour: 4,
  newPerDay: null,
  reviewsPerDay: null
}

/** Cards em aprendizado entram na fila até este tempo antes de vencerem (como no Anki). */
const LEARN_AHEAD_MS = 20 * 60_000
const DAY_MS = 86_400_000

/** Remove duplicatas (mesmo id) e ordena por data: as duas máquinas chegam ao mesmo estado. */
export function sortReviews(reviews: Review[]): Review[] {
  const unique = new Map(reviews.map((r) => [r.id, r]))
  return [...unique.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
}

export function replay(reviews: Review[], scheduler: Scheduler, addedAt: Date): CardState {
  let state = scheduler.empty(addedAt)
  for (const r of sortReviews(reviews)) state = scheduler.next(state, r.rating, new Date(r.at))
  return state
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Dia de estudo (data local, deslocada pela hora de virada) no formato AAAA-MM-DD. */
export function dayKey(date: Date, dayStartHour: number): string {
  const d = new Date(date.getTime() - dayStartHour * 3_600_000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function studyDayBounds(now: Date, dayStartHour: number): { start: Date; end: Date } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), dayStartHour)
  if (now.getHours() < dayStartHour) start.setDate(start.getDate() - 1)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start, end }
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS)

export interface StudyCard {
  noteId: Id
  /** Blocos da nota: o card entra no baralho de cada um. */
  categoryIds: Id[]
  meta: StudyCardMeta
  state: CardState
  firstReviewAt: string | null
  lastReview: Review | null
  /** Hash do conteúdo atual da nota. */
  noteHash: string
}

export type CardStatus = 'new' | 'overdue' | 'due' | 'scheduled' | 'suspended' | 'buried'

export function cardStatus(card: StudyCard, now: Date, settings: StudySettings): CardStatus {
  if (card.meta.suspended) return 'suspended'
  if (card.meta.buriedUntil && Date.parse(card.meta.buriedUntil) > now.getTime()) return 'buried'
  if (card.state.phase === 'new') return 'new'
  const due = Date.parse(card.state.due)
  const { start, end } = studyDayBounds(now, settings.dayStartHour)
  if (due < start.getTime()) return 'overdue'
  if (card.state.phase === 'learning' || card.state.phase === 'relearning') {
    return due <= now.getTime() + LEARN_AHEAD_MS ? 'due' : 'scheduled'
  }
  return due < end.getTime() ? 'due' : 'scheduled'
}

export type QueueStatus = 'overdue' | 'due' | 'new'

/**
 * Seção dos cards que não estão em bloco nenhum. Ids de bloco são ULIDs, então não há colisão.
 */
export const NO_BLOCK = '-'

/** O card entra no recorte se está em algum dos blocos (ou sem bloco, com NO_BLOCK na lista). */
function inSections(card: StudyCard, sections: ReadonlySet<Id>): boolean {
  if (card.categoryIds.length === 0) return sections.has(NO_BLOCK)
  return card.categoryIds.some((id) => sections.has(id))
}

export interface QueueItem {
  noteId: Id
  status: QueueStatus
}

/**
 * Fila do momento: atrasados (os de menor chance de lembrar primeiro), os de hoje e os novos
 * (mais antigos primeiro). Sem limite diário por padrão: depois de dias sem abrir o app,
 * tudo o que acumulou aparece.
 */
export function buildQueue(
  cards: StudyCard[],
  now: Date,
  settings: StudySettings,
  scheduler: Scheduler,
  options: {
    /**
     * Seções (blocos) a revisar, misturadas numa fila só; NO_BLOCK traz os cards sem bloco.
     * Ausente = todas. Lista vazia = fila vazia.
     */
    blockIds?: readonly Id[]
    /**
     * Seleção no canvas: só esses cards, e só os vencidos (os novos ficam de fora: não venceram e
     * não têm tinta). Como só entram vencidos, responder tira o card da fila, como nas outras sessões.
     */
    noteIds?: readonly Id[]
  } = {}
): QueueItem[] {
  const { blockIds, noteIds } = options
  const selected = noteIds ? new Set(noteIds) : null
  const sections = blockIds ? new Set(blockIds) : null
  const scoped = cards.filter(
    (c) => (!sections || inSections(c, sections)) && (!selected || selected.has(c.noteId))
  )
  const today = dayKey(now, settings.dayStartHour)
  const withStatus = scoped.map((c) => ({ card: c, status: cardStatus(c, now, settings) }))

  const overdue = withStatus
    .filter((x) => x.status === 'overdue')
    .map((x) => ({ ...x, r: scheduler.retrievability(x.card.state, now) }))
    .sort((a, b) => a.r - b.r || a.card.state.due.localeCompare(b.card.state.due))
  const due = withStatus
    .filter((x) => x.status === 'due')
    .sort((a, b) => a.card.state.due.localeCompare(b.card.state.due))
  const fresh = withStatus
    .filter((x) => x.status === 'new' && !selected)
    .sort(
      (a, b) =>
        a.card.meta.addedAt.localeCompare(b.card.meta.addedAt) ||
        a.card.noteId.localeCompare(b.card.noteId)
    )

  const introducedToday = cards.filter(
    (c) => c.firstReviewAt && dayKey(new Date(c.firstReviewAt), settings.dayStartHour) === today
  ).length
  const reviewedToday = cards.filter(
    (c) =>
      c.lastReview &&
      dayKey(new Date(c.lastReview.at), settings.dayStartHour) === today &&
      !(c.firstReviewAt && dayKey(new Date(c.firstReviewAt), settings.dayStartHour) === today)
  ).length

  const reviews = [...overdue, ...due]
  const reviewsAllowed =
    settings.reviewsPerDay === null
      ? reviews.length
      : Math.max(0, settings.reviewsPerDay - reviewedToday)
  const newAllowed =
    settings.newPerDay === null ? fresh.length : Math.max(0, settings.newPerDay - introducedToday)

  return [
    ...reviews
      .slice(0, reviewsAllowed)
      .map((x) => ({ noteId: x.card.noteId, status: x.status as QueueStatus })),
    ...fresh.slice(0, newAllowed).map((x) => ({ noteId: x.card.noteId, status: 'new' as const }))
  ]
}

/**
 * Quantos cards cada seção revisaria agora (a fila dela, com os limites diários). Um card em dois
 * blocos conta nos dois, então a soma pode passar da fila geral. NO_BLOCK conta os cards sem bloco.
 */
export function sectionCounts(
  cards: StudyCard[],
  now: Date,
  settings: StudySettings,
  scheduler: Scheduler
): Record<Id, number> {
  const ids = new Set(
    cards.flatMap((c) => (c.categoryIds.length === 0 ? [NO_BLOCK] : c.categoryIds))
  )
  const counts: Record<Id, number> = {}
  for (const id of ids) {
    counts[id] = buildQueue(cards, now, settings, scheduler, { blockIds: [id] }).length
  }
  return counts
}

export interface StudyStats {
  overdue: number
  dueToday: number
  new: number
  suspended: number
  total: number
  /**
   * Tudo o que entra na revisão de hoje: atrasadas, as de hoje e as novas, já com os limites
   * diários. É o mesmo número da fila e do botão "Revisar agora", e concorda com o selo
   * "Nova · revisar hoje".
   */
  today: number
  /** Revisões dos próximos 7 dias de estudo; hoje é a fila de hoje (inclui atrasadas e novas). */
  forecast: { day: string; count: number }[]
  /** Dias de estudo seguidos com pelo menos uma revisão (terminando hoje ou ontem). */
  streak: number
  /** Revisões por dia nos últimos 28 dias, do mais antigo para hoje. */
  reviewsByDay: { day: string; count: number }[]
  lastReviewAt: string | null
  /** Dias de estudo desde a última revisão; null se nunca revisou. */
  daysAway: number | null
}

const addDays = (d: Date, n: number) => {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

export function studyStats(
  cards: StudyCard[],
  reviews: Review[],
  now: Date,
  settings: StudySettings,
  scheduler: Scheduler
): StudyStats {
  const h = settings.dayStartHour
  const inSession = buildQueue(cards, now, settings, scheduler).length
  const statuses = cards.map((c) => cardStatus(c, now, settings))
  const count = (s: CardStatus) => statuses.filter((x) => x === s).length

  const { start } = studyDayBounds(now, h)
  const forecast = Array.from({ length: 7 }, (_, k) => ({
    day: dayKey(addDays(start, k), 0),
    from: addDays(start, k).getTime(),
    to: addDays(start, k + 1).getTime(),
    count: 0
  }))
  cards.forEach((c, i) => {
    const status = statuses[i]
    if (status === 'suspended' || status === 'new') return
    if (status === 'overdue') {
      forecast[0]!.count++
      return
    }
    const due = Date.parse(c.state.due)
    const slot = forecast.find((f) => due >= f.from && due < f.to)
    if (slot) slot.count++
  })

  const today = dayKey(now, h)
  const byDay = new Map<string, number>()
  for (const r of reviews) {
    const k = dayKey(new Date(r.at), h)
    byDay.set(k, (byDay.get(k) ?? 0) + 1)
  }
  let streak = 0
  let cursor = byDay.has(today) ? start : addDays(start, -1)
  while (byDay.has(dayKey(cursor, 0))) {
    streak++
    cursor = addDays(cursor, -1)
  }
  const reviewsByDay = Array.from({ length: 28 }, (_, k) => {
    const day = dayKey(addDays(start, k - 27), 0)
    return { day, count: byDay.get(day) ?? 0 }
  })

  const lastReviewAt = reviews.reduce<string | null>(
    (max, r) => (max === null || r.at > max ? r.at : max),
    null
  )

  return {
    overdue: count('overdue'),
    dueToday: count('due'),
    new: count('new'),
    suspended: count('suspended'),
    total: cards.length,
    today: inSession,
    // Hoje é a fila de hoje: sem isso, um card novo dizia "revisar hoje" e a barra ficava vazia.
    forecast: forecast.map(({ day, count }, k) => ({ day, count: k === 0 ? inSession : count })),
    streak,
    reviewsByDay,
    lastReviewAt,
    daysAway: lastReviewAt === null ? null : daysBetween(dayKey(new Date(lastReviewAt), h), today)
  }
}

const decimal = (n: number) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

/** Intervalo curto para os botões ("Bom · 4 d"). */
export function formatInterval(from: Date, to: Date): string {
  const ms = Math.max(0, to.getTime() - from.getTime())
  const minutes = ms / 60_000
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`
  const hours = minutes / 60
  if (hours < 24) return `${Math.round(hours)} h`
  const days = hours / 24
  if (days < 30) return `${Math.round(days)} d`
  if (days < 365) return `${decimal(days / 30.44)} m`
  return `${decimal(days / 365.25)} a`
}
