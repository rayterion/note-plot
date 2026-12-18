// Serviço de estudo de uma pasta: cards (notas do espaço Estudos), histórico e configurações.
// O estado de cada card é recalculado do histórico; nada de estado "salvo" que possa divergir.

import type { NoteView } from './board'
import { cardInk, type InkLevel } from './ink'
import type {
  CardPhase,
  CardState,
  Id,
  Rating,
  Review,
  StudyCardMeta,
  StudySettings
} from './model'
import type { Scheduler, StudyRepository } from './ports'
import {
  DEFAULT_STUDY_SETTINGS,
  buildQueue,
  cardStatus,
  dayKey,
  formatInterval,
  replay,
  sectionCounts,
  sortReviews,
  studyDayBounds,
  studyStats,
  type CardStatus,
  type QueueItem,
  type StudyCard,
  type StudyStats
} from './study'

export interface StudyBadge {
  status: CardStatus
  phase: CardPhase
  due: string
  /** Dias de atraso (só para 'overdue'). */
  overdueDays: number
  /** O conteúdo mudou desde a última revisão. */
  changed: boolean
  /**
   * Quando é a próxima revisão: "hoje" para card novo (já está na fila) e o tempo até vencer para
   * card agendado ("4 d", "2,1 m"). null quando não se sabe (novo com limite diário de novos) ou
   * não se aplica (vencido, atrasado, pausado, adiado).
   */
  nextIn: string | null
}

export interface PreviewOption {
  rating: Rating
  label: string
}

export interface StudyService {
  load(notes: NoteView[]): Promise<void>
  /** Relê cards, histórico e configurações (mudanças da outra máquina). */
  reload(notes: NoteView[]): Promise<boolean>
  /** Cria o card das notas que entraram no espaço Estudos. */
  sync(notes: NoteView[]): Promise<void>
  /** Fila do momento; com blockIds, só dessas seções (NO_BLOCK = cards sem bloco). */
  queue(notes: NoteView[], blockIds?: readonly Id[]): QueueItem[]
  /** Quanto cada seção (bloco) tem para revisar agora. */
  sectionCounts(notes: NoteView[]): Record<Id, number>
  /** Fila dos cards selecionados no canvas: só os vencidos. */
  selectionQueue(notes: NoteView[], noteIds: readonly Id[]): QueueItem[]
  stats(notes: NoteView[]): StudyStats
  badge(note: NoteView): StudyBadge | null
  /** Selos de todas as notas de Estudos, recalculados para agora (mudam com o tempo). */
  badges(notes: NoteView[]): Record<Id, StudyBadge>
  /** Tinta dos cards que não estão inteiros; id ausente = tinta inteira. */
  memory(notes: NoteView[]): Record<Id, InkLevel>
  /** Tinta de uma nota; null se ela não tem (nota comum, card novo ou pausado). */
  inkOf(note: NoteView): InkLevel | null
  preview(noteId: Id): PreviewOption[]
  review(note: NoteView, rating: Rating, durationMs: number): Promise<void>
  /** Desfaz a última revisão feita nesta sessão, nesta máquina. Devolve a nota. */
  undo(): Promise<Id | null>
  /** A revisão que `undo` desfaria agora, sem desfazer; null = nada a desfazer. */
  peekUndo(): Review | null
  suspend(noteId: Id, suspended: boolean): Promise<void>
  /** Adia até o próximo dia de estudo. */
  bury(noteId: Id): Promise<void>
  settings(): StudySettings
  updateSettings(patch: Partial<StudySettings>): Promise<StudySettings>
  /** Cópia do estado de estudo agora (cards, histórico e configurações): o que vai para o celular. */
  data(): StudyData
  /**
   * Grava as revisões que chegaram de fora (do celular) e já as conta no estado. Ignora as que já
   * existem (por id); devolve quantas eram novas. Não entram no "desfazer".
   */
  importReviews(reviews: Review[]): Promise<number>
}

export interface StudyData {
  cards: StudyCardMeta[]
  reviews: Review[]
  settings: StudySettings
}

export interface StudyDeps {
  repo: StudyRepository
  scheduler: (settings: StudySettings) => Scheduler
  newId: () => Id
  now: () => Date
  installId: string
}

const DAY_MS = 86_400_000

/**
 * Fase mostrada no selo e usada por estado:. Sem passos de aprendizado (decisão 49), o FSRS põe todo
 * card em `review` desde a primeira resposta, até depois de "Errei". Então quem decide é a nota da
 * última revisão: depois de "Errei", o card está aprendendo (de novo, se já tinha errado antes de
 * aprendido) até a próxima resposta que não seja Errei. É a mesma regra do teto da tinta.
 */
function phaseOf(card: StudyCard): CardPhase {
  if (card.lastReview?.rating !== 1 || card.state.phase !== 'review') return card.state.phase
  return card.state.lapses > 0 ? 'relearning' : 'learning'
}

const RATINGS: Rating[] = [1, 2, 3, 4]

function validate(s: StudySettings): StudySettings {
  if (!(s.retention >= 0.7 && s.retention <= 0.99))
    throw new Error('Retenção deve ficar entre 70% e 99%')
  if (!Number.isInteger(s.dayStartHour) || s.dayStartHour < 0 || s.dayStartHour > 23) {
    throw new Error('Hora de virada do dia inválida (0–23)')
  }
  for (const limit of [s.newPerDay, s.reviewsPerDay]) {
    if (limit !== null && !(Number.isInteger(limit) && limit >= 0))
      throw new Error('Limite diário inválido')
  }
  return s
}

export function createStudy({
  repo,
  scheduler: makeScheduler,
  newId,
  now,
  installId
}: StudyDeps): StudyService {
  let settings = DEFAULT_STUDY_SETTINGS
  let scheduler = makeScheduler(settings)
  let metas = new Map<Id, StudyCardMeta>()
  let byNote = new Map<Id, Review[]>()
  let fingerprint = ''
  // Estado recalculado por card, válido enquanto o histórico dele não mudar.
  const states = new Map<Id, { reviews: Review[]; state: CardState }>()
  // Revisões feitas nesta sessão (só elas podem ser desfeitas).
  const undoStack: Review[] = []

  function indexReviews(reviews: Review[]) {
    byNote = new Map()
    for (const r of sortReviews(reviews)) byNote.set(r.noteId, [...(byNote.get(r.noteId) ?? []), r])
    states.clear()
  }

  function stateOf(meta: StudyCardMeta): CardState {
    const reviews = byNote.get(meta.id) ?? []
    const cached = states.get(meta.id)
    if (cached && cached.reviews === reviews) return cached.state
    const state = replay(reviews, scheduler, new Date(meta.addedAt))
    states.set(meta.id, { reviews, state })
    return state
  }

  function cardOf(note: NoteView): StudyCard | null {
    const meta = metas.get(note.id)
    if (!meta || note.space !== 'study') return null
    const reviews = byNote.get(note.id) ?? []
    return {
      noteId: note.id,
      categoryIds: note.categoryIds,
      meta,
      state: stateOf(meta),
      firstReviewAt: reviews[0]?.at ?? null,
      lastReview: reviews.at(-1) ?? null,
      noteHash: note.hash
    }
  }

  const cardsOf = (notes: NoteView[]) => notes.flatMap((n) => cardOf(n) ?? [])

  function inkOf(note: NoteView): InkLevel | null {
    const card = cardOf(note)
    return card ? cardInk(card, now(), settings, scheduler) : null
  }

  /** Impressão do estado em memória: a releitura só avisa se algo mudou por fora. */
  const currentFingerprint = () =>
    JSON.stringify([
      settings,
      [...metas.values()].sort((a, b) => a.id.localeCompare(b.id)),
      [...byNote.values()]
        .flat()
        .map((r) => r.id)
        .sort()
    ])

  async function readAll(): Promise<void> {
    const [loaded, cards, reviews] = await Promise.all([
      repo.settings.load(),
      repo.cards.list(),
      repo.reviews.list()
    ])
    settings = { ...DEFAULT_STUDY_SETTINGS, ...(loaded ?? {}) }
    scheduler = makeScheduler(settings)
    metas = new Map(cards.map((c) => [c.id, c]))
    indexReviews(reviews)
  }

  async function ensureCards(notes: NoteView[]): Promise<void> {
    for (const n of notes) {
      if (n.space !== 'study' || metas.has(n.id)) continue
      const meta: StudyCardMeta = {
        id: n.id,
        addedAt: now().toISOString(),
        suspended: false,
        buriedUntil: null
      }
      await repo.cards.write(meta)
      metas.set(n.id, meta)
    }
  }

  async function writeMeta(noteId: Id, patch: Partial<StudyCardMeta>): Promise<void> {
    const current = metas.get(noteId)
    if (!current) throw new Error(`Card de estudo não encontrado: ${noteId}`)
    const next = { ...current, ...patch }
    await repo.cards.write(next)
    metas.set(noteId, next)
    states.delete(noteId)
    fingerprint = currentFingerprint()
  }

  return {
    async load(notes) {
      await readAll()
      await ensureCards(notes)
      fingerprint = currentFingerprint()
    },

    async reload(notes) {
      const before = fingerprint
      await readAll()
      await ensureCards(notes)
      fingerprint = currentFingerprint()
      return fingerprint !== before
    },

    async sync(notes) {
      await ensureCards(notes)
      fingerprint = currentFingerprint()
    },

    queue: (notes, blockIds) =>
      buildQueue(cardsOf(notes), now(), settings, scheduler, { blockIds }),

    sectionCounts: (notes) => sectionCounts(cardsOf(notes), now(), settings, scheduler),

    selectionQueue: (notes, noteIds) =>
      buildQueue(cardsOf(notes), now(), settings, scheduler, { noteIds }),

    stats(notes) {
      const all = [...byNote.values()].flat()
      return studyStats(cardsOf(notes), all, now(), settings, scheduler)
    },

    badge(note) {
      const card = cardOf(note)
      if (!card) return null
      const status = cardStatus(card, now(), settings)
      const h = settings.dayStartHour
      const overdueDays =
        status === 'overdue'
          ? Math.round(
              (Date.parse(`${dayKey(now(), h)}T00:00:00Z`) -
                Date.parse(`${dayKey(new Date(card.state.due), h)}T00:00:00Z`)) /
                DAY_MS
            )
          : 0
      return {
        status,
        phase: phaseOf(card),
        due: card.state.due,
        overdueDays,
        changed: card.lastReview !== null && card.lastReview.contentHash !== note.hash,
        nextIn:
          status === 'new'
            ? settings.newPerDay === null
              ? 'hoje'
              : null
            : status === 'scheduled'
              ? formatInterval(now(), new Date(card.state.due))
              : null
      }
    },

    memory(notes) {
      const levels: Record<Id, InkLevel> = {}
      for (const note of notes) {
        const level = inkOf(note)
        if (level !== null && level < 4) levels[note.id] = level
      }
      return levels
    },

    inkOf,

    badges(notes) {
      const all: Record<Id, StudyBadge> = {}
      for (const note of notes) {
        const badge = this.badge(note)
        if (badge) all[note.id] = badge
      }
      return all
    },

    preview(noteId) {
      const meta = metas.get(noteId)
      if (!meta) throw new Error(`Card de estudo não encontrado: ${noteId}`)
      const state = stateOf(meta)
      const t = now()
      return RATINGS.map((rating) => ({
        rating,
        label: formatInterval(t, new Date(scheduler.next(state, rating, t).due))
      }))
    },

    async review(note, rating, durationMs) {
      if (!metas.has(note.id)) throw new Error(`Card de estudo não encontrado: ${note.id}`)
      const review: Review = {
        id: newId(),
        noteId: note.id,
        at: now().toISOString(),
        rating,
        durationMs: Math.max(0, Math.round(durationMs)),
        contentHash: note.hash,
        installId
      }
      await repo.reviews.add(review)
      byNote.set(note.id, [...(byNote.get(note.id) ?? []), review])
      // Revisar tira o adiamento, se havia.
      if (metas.get(note.id)?.buriedUntil) await writeMeta(note.id, { buriedUntil: null })
      undoStack.push(review)
      fingerprint = currentFingerprint()
    },

    peekUndo: () => (undoStack.at(-1) ? { ...(undoStack.at(-1) as Review) } : null),

    async undo() {
      const last = undoStack.pop()
      if (!last) return null
      await repo.reviews.remove(last)
      byNote.set(
        last.noteId,
        (byNote.get(last.noteId) ?? []).filter((r) => r.id !== last.id)
      )
      fingerprint = currentFingerprint()
      return last.noteId
    },

    suspend: (noteId, suspended) => writeMeta(noteId, { suspended }),

    bury: (noteId) =>
      writeMeta(noteId, {
        buriedUntil: studyDayBounds(now(), settings.dayStartHour).end.toISOString()
      }),

    settings: () => settings,

    data: () => ({
      cards: [...metas.values()].map((m) => ({ ...m })).sort((a, b) => a.id.localeCompare(b.id)),
      reviews: sortReviews([...byNote.values()].flat()).map((r) => ({ ...r })),
      settings: { ...settings }
    }),

    async importReviews(incoming) {
      const known = new Set([...byNote.values()].flatMap((rs) => rs.map((r) => r.id)))
      const fresh = sortReviews(incoming.filter((r) => !known.has(r.id)))
      if (fresh.length === 0) return 0
      for (const review of fresh) await repo.reviews.add(review)
      indexReviews([...byNote.values(), fresh].flat())
      fingerprint = currentFingerprint()
      return fresh.length
    },

    async updateSettings(patch) {
      const next = validate({ ...settings, ...patch })
      await repo.settings.save(next)
      settings = next
      scheduler = makeScheduler(settings)
      states.clear()
      fingerprint = currentFingerprint()
      return settings
    }
  }
}
