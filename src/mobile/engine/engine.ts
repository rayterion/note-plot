// O motor do celular: guarda o baralho e as revisões no aparelho, sincroniza com o servidor e
// entrega as filas de estudo. Não conhece tela, rede nem IndexedDB: tudo entra por `EngineDeps`.
//
// As regras de estudo são as do computador: o motor monta as notas do baralho e roda o mesmo
// `createStudy` (fila, agendamento, limites diários), com um repositório que grava no aparelho.

import type { NoteView } from '../../core/board'
import { cardSources } from '../../core/card'
import type {
  EntityRepository,
  ReviewRepository,
  Scheduler,
  StudyRepository,
  SyncRemote
} from '../../core/ports'
import type { Id, Rating, Review, StudyCardMeta, StudySettings } from '../../core/model'
import { snapshotCardMetas, snapshotNotes, type PhoneSnapshot } from '../../core/phoneSnapshot'
import { NO_BLOCK, type QueueItem } from '../../core/study'
import { createStudy, type PreviewOption, type StudyService } from '../../core/studyService'
import { SyncError, downloadDeck, syncReviews, type SyncErrorKind } from '../../core/sync'
import type { MobileConfig, MobileMeta, MobileStore, StoredDeck } from './store'

export interface EngineDeps {
  store: MobileStore
  createRemote: (config: MobileConfig) => SyncRemote
  scheduler: (settings: StudySettings) => Scheduler
  newId: () => Id
  now: () => Date
}

export interface EngineError {
  kind: SyncErrorKind | 'unknown'
  message: string
}

export interface EngineStatus {
  configured: boolean
  hasDeck: boolean
  /** Configurado, mas o computador ainda não enviou nenhum baralho. */
  waitingForDeck: boolean
  syncing: boolean
  lastSyncAt: string | null
  lastError: EngineError | null
  /** Revisões feitas aqui que o servidor ainda não confirmou. */
  pending: number
}

export interface DeckInfo {
  id: Id
  name: string
  due: number
}

export interface CardView {
  noteId: Id
  title: string
  /** Pergunta (com as lacunas ainda escritas); null = a frente é só o título. */
  front: string | null
  back: string
  blanks: number
  /** O que cada botão de resposta agenda ("10 min", "4 d"…). */
  preview: PreviewOption[]
}

export interface Engine {
  /** Lê o aparelho. Chame uma vez ao abrir o app. */
  start(): Promise<EngineStatus>
  status(): EngineStatus
  /**
   * Testa uma conexão sem guardar nada: endereço, token e frase-senha. Rejeita com SyncError (ou
   * Error se faltar campo). Quem conecta chama isto antes de `configure`.
   */
  verify(config: MobileConfig): Promise<void>
  /** O endereço do servidor conectado; null = desconectado. */
  serverUrl(): string | null
  /** Guarda a conexão (null desconecta e apaga baralho e revisões). Outro servidor recomeça do zero. */
  configure(config: MobileConfig | null): Promise<EngineStatus>
  /** Envia as revisões, traz as novas e baixa o baralho se mudou. Nunca rejeita: o erro vai no status. */
  sync(): Promise<EngineStatus>
  decks(): { total: number; sections: DeckInfo[] }
  queue(blockIds?: Id[]): QueueItem[]
  card(noteId: Id): CardView
  answer(noteId: Id, rating: Rating, durationMs: number): Promise<void>
  /** Só vale para respostas que o servidor ainda não tem (senão voltariam na próxima sincronização). */
  canUndo(): boolean
  undo(): Promise<Id | null>
  subscribe(listener: () => void): () => void
}

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, '')

function cleanConfig(config: MobileConfig): MobileConfig {
  const clean = {
    serverUrl: normalizeUrl(config.serverUrl),
    token: config.token.trim(),
    passphrase: config.passphrase
  }
  if (!clean.serverUrl || !clean.token || !clean.passphrase) {
    throw new Error('Preencha o endereço, o token e a frase-senha')
  }
  return clean
}

export function describeError(error: unknown): EngineError {
  if (error instanceof SyncError) return { kind: error.kind, message: error.message }
  return { kind: 'unknown', message: 'Falha inesperada ao sincronizar' }
}

export function createEngine(deps: EngineDeps): Engine {
  const { store } = deps

  let config: MobileConfig | null = null
  let deck: StoredDeck | null = null
  let reviews = new Map<Id, Review>()
  let outbox = new Set<Id>()
  let meta: MobileMeta = { cursor: 0, installId: null, lastSyncAt: null }
  let notes: NoteView[] = []
  let study: StudyService | null = null

  let syncing = false
  let lastError: EngineError | null = null
  let inFlight: Promise<EngineStatus> | null = null
  const listeners = new Set<() => void>()
  const changed = () => listeners.forEach((l) => l())

  /** Repositório de estudo em cima do aparelho: o motor é dono do estado, o IndexedDB é o disco. */
  function repository(snapshot: PhoneSnapshot): StudyRepository {
    const cards = new Map<Id, StudyCardMeta>(snapshotCardMetas(snapshot).map((c) => [c.id, c]))
    const cardRepo: EntityRepository<StudyCardMeta> = {
      list: async () => [...cards.values()].map((c) => ({ ...c })),
      // Suspender e adiar não existem no celular: o que se escreve aqui vale só até o próximo baralho.
      write: async (c) => void cards.set(c.id, { ...c }),
      remove: async (id) => void cards.delete(id)
    }
    const reviewRepo: ReviewRepository = {
      list: async () => [...reviews.values()],
      add: async (review) => {
        reviews.set(review.id, review)
        outbox.add(review.id)
        await store.putReviews([review])
        await store.addOutbox([review.id])
      },
      remove: async (review) => {
        reviews.delete(review.id)
        outbox.delete(review.id)
        await store.deleteReview(review.id)
        await store.removeOutbox([review.id])
      }
    }
    return {
      cards: cardRepo,
      reviews: reviewRepo,
      settings: { load: async () => ({ ...snapshot.settings }), save: async () => {} }
    }
  }

  async function rebuild(): Promise<void> {
    if (!deck) {
      study = null
      notes = []
      return
    }
    notes = snapshotNotes(deck.snapshot)
    study = createStudy({
      repo: repository(deck.snapshot),
      scheduler: deps.scheduler,
      newId: deps.newId,
      now: deps.now,
      installId: meta.installId ?? 'iphone'
    })
    await study.load(notes)
  }

  function status(): EngineStatus {
    return {
      configured: config !== null,
      hasDeck: deck !== null,
      waitingForDeck:
        config !== null && deck === null && lastError === null && meta.lastSyncAt !== null,
      syncing,
      lastSyncAt: meta.lastSyncAt,
      lastError,
      pending: outbox.size
    }
  }

  async function cycle(): Promise<void> {
    if (!config) return
    const remote = deps.createRemote(config)
    try {
      // Primeiro o trabalho do usuário (revisões); depois o baralho, que pode falhar por frase errada.
      const pending = [...outbox].flatMap((id) => reviews.get(id) ?? [])
      const done = await syncReviews(remote, { cursor: meta.cursor, pending })
      const known = new Set(reviews.keys())
      const fresh = done.incoming.filter((r) => !known.has(r.id))
      if (fresh.length > 0) {
        await store.putReviews(fresh)
        for (const r of fresh) reviews.set(r.id, r)
      }
      await store.removeOutbox(pending.map((r) => r.id))
      for (const r of pending) outbox.delete(r.id)
      meta = { ...meta, cursor: done.cursor }
      await store.setMeta({ cursor: done.cursor })

      const downloaded = await downloadDeck(remote, config.passphrase, deck?.fingerprint ?? null)
      if (downloaded && downloaded !== 'unchanged') {
        deck = { snapshot: downloaded.snapshot, fingerprint: downloaded.fingerprint }
        await store.setDeck(deck)
      }
      if (fresh.length > 0 || (downloaded && downloaded !== 'unchanged')) await rebuild()

      lastError = null
      meta = { ...meta, lastSyncAt: deps.now().toISOString() }
      await store.setMeta({ lastSyncAt: meta.lastSyncAt })
    } catch (error) {
      lastError = describeError(error)
    }
  }

  function sync(): Promise<EngineStatus> {
    if (inFlight) return inFlight
    syncing = true
    changed()
    inFlight = cycle().then(() => {
      syncing = false
      inFlight = null
      changed()
      return status()
    })
    return inFlight
  }

  const lastUndoable = (): Review | null => {
    const last = study?.peekUndo() ?? null
    return last && outbox.has(last.id) ? last : null
  }

  return {
    async start() {
      config = await store.getConfig()
      deck = await store.getDeck()
      reviews = new Map((await store.getReviews()).map((r) => [r.id, r]))
      outbox = new Set(await store.getOutbox())
      meta = await store.getMeta()
      if (!meta.installId) {
        meta = { ...meta, installId: `iphone-${deps.newId()}` }
        await store.setMeta({ installId: meta.installId })
      }
      await rebuild()
      return status()
    },

    status,

    async verify(candidate) {
      const clean = cleanConfig(candidate)
      const remote = deps.createRemote(clean)
      await remote.ping()
      // Com baralho no servidor, abrir é a prova de que a frase-senha está certa.
      await downloadDeck(remote, clean.passphrase, null)
    },

    serverUrl: () => (config ? normalizeUrl(config.serverUrl) : null),

    async configure(next) {
      if (next === null) {
        const installId = meta.installId
        await store.clear()
        await store.setMeta({ installId })
        config = null
        deck = null
        reviews = new Map()
        outbox = new Set()
        meta = { cursor: 0, installId, lastSyncAt: null }
      } else {
        const clean = cleanConfig(next)
        const otherServer = config !== null && normalizeUrl(config.serverUrl) !== clean.serverUrl
        if (otherServer) {
          const installId = meta.installId
          await store.clear()
          await store.setMeta({ installId })
          deck = null
          reviews = new Map()
          outbox = new Set()
          meta = { cursor: 0, installId, lastSyncAt: null }
        }
        config = clean
        await store.setConfig(clean)
      }
      lastError = null
      await rebuild()
      changed()
      return status()
    },

    sync,

    decks() {
      if (!study) return { total: 0, sections: [] }
      const counts = study.sectionCounts(notes)
      const names = new Map(deck?.snapshot.blocks.map((b) => [b.id, b.name]) ?? [])
      const hasLoose = notes.some((n) => n.categoryIds.length === 0)
      const sections: DeckInfo[] = [
        ...[...names].map(([id, name]) => ({ id, name, due: counts[id] ?? 0 })),
        ...(hasLoose ? [{ id: NO_BLOCK, name: 'Sem bloco', due: counts[NO_BLOCK] ?? 0 }] : [])
      ]
      // Pelo nome, com "Sem bloco" sempre por último.
      sections.sort(
        (a, b) =>
          Number(a.id === NO_BLOCK) - Number(b.id === NO_BLOCK) ||
          a.name.localeCompare(b.name, 'pt-BR')
      )
      return { total: study.queue(notes).length, sections }
    },

    queue: (blockIds) => (study ? study.queue(notes, blockIds) : []),

    card(noteId) {
      const note = notes.find((n) => n.id === noteId)
      if (!note || !study) throw new Error(`Card não encontrado: ${noteId}`)
      const { front, back, blanks } = cardSources(note.text)
      return { noteId, title: note.title, front, back, blanks, preview: study.preview(noteId) }
    },

    async answer(noteId, rating, durationMs) {
      const note = notes.find((n) => n.id === noteId)
      if (!note || !study) throw new Error(`Card não encontrado: ${noteId}`)
      await study.review(note, rating, durationMs)
      changed()
    },

    canUndo: () => lastUndoable() !== null,

    async undo() {
      if (!study || !lastUndoable()) return null
      const id = await study.undo()
      changed()
      return id
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}
