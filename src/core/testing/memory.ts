// Repositórios em memória para testes do núcleo.

import type {
  CardState,
  LocalConfig,
  Id,
  NoteContent,
  Rating,
  Review,
  StudyCardMeta,
  StudySettings
} from '../model'
import { fold } from '../fold'
import { contentHash } from '../hash'
import { parseVersionId, versionId } from '../history'
import type {
  AiChannel,
  AiCommandFile,
  EntityRepository,
  FileStat,
  HistoryRepository,
  IndexedDoc,
  LocalConfigStore,
  MetadataRepository,
  NoteRepository,
  NoteVersion,
  RemoteDeck,
  RemoteReviewPage,
  ReviewRepository,
  Scheduler,
  StudyRepository,
  SyncRemote,
  TextHit,
  TextIndex,
  TrashEntry,
  TrashRepository,
  UpdateEvent,
  Updater
} from '../ports'

export class MemoryNoteRepository implements NoteRepository {
  files = new Map<string, string>()
  /** Arquivos lidos, na ordem (para testar que a releitura só lê o que mudou). */
  reads: string[] = []

  async stats(): Promise<FileStat[]> {
    // "Data de modificação" derivada do conteúdo: qualquer mudança no Map é percebida.
    return [...this.files].map(([fileName, text]) => ({
      fileName,
      mtimeMs: parseInt(contentHash(text), 16),
      size: text.length
    }))
  }

  async read(fileName: string): Promise<string | null> {
    this.reads.push(fileName)
    return this.files.get(fileName) ?? null
  }

  async write(note: NoteContent): Promise<void> {
    this.files.set(note.fileName, note.text)
  }

  async remove(fileName: string): Promise<void> {
    this.files.delete(fileName)
  }
}

export class MemoryEntityRepository<T extends { id: Id }> implements EntityRepository<T> {
  items = new Map<Id, T>()

  async list(): Promise<T[]> {
    return [...this.items.values()].map((i) => structuredClone(i))
  }

  async write(entity: T): Promise<void> {
    this.items.set(entity.id, structuredClone(entity))
  }

  async remove(id: Id): Promise<void> {
    this.items.delete(id)
  }
}

export class MemoryTrash implements TrashRepository {
  items = new Map<Id, { entry: TrashEntry; content: string | null }>()
  async put(entry: TrashEntry, content?: string): Promise<void> {
    this.items.set(entry.id, { entry: structuredClone(entry), content: content ?? null })
  }
  async get(id: Id) {
    const item = this.items.get(id)
    return item ? structuredClone(item) : null
  }
  async list(): Promise<TrashEntry[]> {
    return [...this.items.values()]
      .map((i) => structuredClone(i.entry))
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt) || b.id.localeCompare(a.id))
  }
  async remove(id: Id): Promise<void> {
    this.items.delete(id)
  }
}

export class MemoryHistory implements HistoryRepository {
  items = new Map<Id, Map<string, string>>()
  async add(noteId: Id, savedAt: Date, text: string): Promise<NoteVersion> {
    const version = { id: versionId(savedAt, text), savedAt: savedAt.toISOString() }
    const versions = this.items.get(noteId) ?? new Map<string, string>()
    versions.set(version.id, text)
    this.items.set(noteId, versions)
    return version
  }
  async list(noteId: Id): Promise<NoteVersion[]> {
    return [...(this.items.get(noteId)?.keys() ?? [])]
      .flatMap((id) => parseVersionId(id) ?? [])
      .sort((a, b) => b.id.localeCompare(a.id))
  }
  async read(noteId: Id, id: string): Promise<string | null> {
    return this.items.get(noteId)?.get(id) ?? null
  }
  async remove(noteId: Id, id: string): Promise<void> {
    this.items.get(noteId)?.delete(id)
  }
  async removeAll(noteId: Id): Promise<void> {
    this.items.delete(noteId)
  }
  /** Textos guardados de uma nota, do mais antigo para o mais novo. */
  texts(noteId: Id): string[] {
    return [...(this.items.get(noteId) ?? [])]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, t]) => t)
  }
}

export function memoryMetadata() {
  return {
    notes: new MemoryEntityRepository(),
    blocks: new MemoryEntityRepository(),
    links: new MemoryEntityRepository(),
    areas: new MemoryEntityRepository(),
    trash: new MemoryTrash(),
    history: new MemoryHistory()
  } satisfies MetadataRepository
}

/** Índice ingênuo: cada palavra da busca precisa ser prefixo de alguma palavra do documento. */
export class NaiveTextIndex implements TextIndex {
  docs = new Map<Id, IndexedDoc>()
  upserts: Id[] = []
  removals: Id[] = []

  upsert(doc: IndexedDoc): void {
    this.docs.set(doc.id, doc)
    this.upserts.push(doc.id)
  }

  remove(id: Id): void {
    this.docs.delete(id)
    this.removals.push(id)
  }

  search(text: string): TextHit[] {
    const words = (s: string) =>
      fold(s)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
    const query = words(text)
    const hits: TextHit[] = []
    for (const doc of this.docs.values()) {
      const title = words(doc.title)
      const body = words(doc.body)
      const terms: string[] = []
      let score = 0
      for (const q of query) {
        const inTitle = title.find((w) => w.startsWith(q))
        const inBody = body.find((w) => w.startsWith(q))
        if (!inTitle && !inBody) {
          score = 0
          break
        }
        terms.push((inTitle ?? inBody)!)
        score += inTitle ? 2 : 1
      }
      if (score > 0) hits.push({ id: doc.id, score, terms })
    }
    return hits.sort((a, b) => b.score - a.score)
  }
}

const MINUTE = 60_000
const DAY = 86_400_000

/** Agendador simples e previsível para testes do núcleo (o app usa FSRS). */
export class FakeScheduler implements Scheduler {
  empty(now: Date): CardState {
    return {
      due: now.toISOString(),
      stability: 0,
      difficulty: 0,
      scheduledDays: 0,
      learningSteps: 0,
      reps: 0,
      lapses: 0,
      phase: 'new',
      lastReview: null
    }
  }

  next(state: CardState, rating: Rating, now: Date): CardState {
    const days =
      rating === 1 ? 0 : rating === 2 ? 1 : rating === 3 ? 2 ** state.reps : 4 ** (state.reps + 1)
    const due = new Date(now.getTime() + (rating === 1 ? 10 * MINUTE : days * DAY))
    return {
      ...state,
      due: due.toISOString(),
      scheduledDays: days,
      stability: days,
      reps: state.reps + 1,
      lapses: state.lapses + (rating === 1 && state.reps > 0 ? 1 : 0),
      phase: rating === 1 ? (state.reps > 0 ? 'relearning' : 'learning') : 'review',
      lastReview: now.toISOString()
    }
  }

  retrievability(state: CardState, now: Date): number {
    if (!state.lastReview) return 0
    const last = Date.parse(state.lastReview)
    const span = Math.max(Date.parse(state.due) - last, MINUTE)
    return 0.9 ** ((now.getTime() - last) / span)
  }
}

export class MemoryReviewRepository implements ReviewRepository {
  items = new Map<Id, Review>()
  async list(): Promise<Review[]> {
    return [...this.items.values()].map((r) => ({ ...r }))
  }
  async add(review: Review): Promise<void> {
    this.items.set(review.id, { ...review })
  }
  async remove(review: Review): Promise<void> {
    this.items.delete(review.id)
  }
}

export function memoryStudy(): StudyRepository & {
  reviews: MemoryReviewRepository
  cards: MemoryEntityRepository<StudyCardMeta>
  saved: { settings: StudySettings | null }
} {
  const saved: { settings: StudySettings | null } = { settings: null }
  return {
    cards: new MemoryEntityRepository<StudyCardMeta>(),
    reviews: new MemoryReviewRepository(),
    settings: {
      load: async () => (saved.settings ? { ...saved.settings } : null),
      save: async (s) => {
        saved.settings = { ...s }
      }
    },
    saved
  }
}

/** Atualizador de mentira: o teste decide o que acontece em cada check. */
export class FakeUpdater implements Updater {
  checks = 0
  installs = 0
  onCheck: () => void | Promise<void> = () => {}
  onInstall: () => void = () => {}
  private listeners = new Set<(event: UpdateEvent) => void>()

  async check(): Promise<void> {
    this.checks++
    await this.onCheck()
  }

  quitAndInstall(): void {
    this.installs++
    this.onInstall()
  }

  onEvent(listener: (event: UpdateEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  emit(event: UpdateEvent): void {
    for (const listener of this.listeners) listener(event)
  }
}

/** Canal de comandos da IA sem disco. Lê e escreve JSON cru, como o arquivo de verdade. */
export class MemoryAiChannel implements AiChannel {
  commands: AiCommandFile | null = null
  resultJson: string | null = null
  boardJson: string | null = null
  guide: string | null = null

  putCommands(raw: string, mtimeMs: number): void {
    this.commands = { raw, mtimeMs }
  }

  result(): Record<string, unknown> | null {
    return this.resultJson === null
      ? null
      : (JSON.parse(this.resultJson) as Record<string, unknown>)
  }

  board(): Record<string, unknown> | null {
    return this.boardJson === null ? null : (JSON.parse(this.boardJson) as Record<string, unknown>)
  }

  async readCommands() {
    return this.commands
  }
  async readResult() {
    return this.resultJson
  }
  async writeResult(json: string) {
    this.resultJson = json
  }
  async writeBoard(json: string) {
    this.boardJson = json
  }
  async writeGuide(markdown: string) {
    this.guide = markdown
  }
}

/** Servidor de sincronização na memória (sem HTTP): o mesmo contrato do servidor de verdade. */
export class MemoryRemote implements SyncRemote {
  deck: RemoteDeck | null = null
  reviews: Review[] = []
  /** Chamadas feitas, na ordem (para testar o que foi ou não enviado). */
  calls: string[] = []
  /** Quando preenchido, a próxima chamada rejeita com este erro (uma vez). */
  failNext: Error | null = null
  private clock = 0

  private maybeFail(): void {
    if (this.failNext) {
      const error = this.failNext
      this.failNext = null
      throw error
    }
  }

  async ping(): Promise<void> {
    this.calls.push('ping')
    this.maybeFail()
  }

  async getDeck(knownFingerprint?: string): Promise<RemoteDeck | 'unchanged' | null> {
    this.calls.push('getDeck')
    this.maybeFail()
    if (!this.deck) return null
    return this.deck.fingerprint === knownFingerprint ? 'unchanged' : { ...this.deck }
  }

  async putDeck(sealed: string, fingerprint: string): Promise<void> {
    this.calls.push('putDeck')
    this.maybeFail()
    this.deck = { sealed, fingerprint, updatedAt: new Date(++this.clock).toISOString() }
  }

  async pushReviews(reviews: Review[]): Promise<void> {
    this.calls.push(`pushReviews:${reviews.length}`)
    this.maybeFail()
    for (const r of reviews) if (!this.reviews.some((x) => x.id === r.id)) this.reviews.push(r)
  }

  async pullReviews(after: number, limit = 500): Promise<RemoteReviewPage> {
    this.calls.push(`pullReviews:${after}`)
    this.maybeFail()
    const slice = this.reviews.slice(after, after + limit + 1)
    const page = slice.slice(0, limit)
    return { reviews: page, cursor: after + page.length, more: slice.length > limit }
  }
}

/** Config local na memória; guarda uma cópia para o teste ver o que foi gravado. */
export class MemoryConfigStore implements LocalConfigStore {
  saves = 0
  constructor(public config: LocalConfig = { lastFolder: null, recentFolders: [] }) {}

  async load(): Promise<LocalConfig> {
    return structuredClone(this.config)
  }

  async save(config: LocalConfig): Promise<void> {
    this.saves++
    this.config = structuredClone(config)
  }
}
