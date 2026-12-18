// Interfaces que isolam o núcleo das dependências externas (fs, chokidar, MiniSearch, ONNX).
// As implementações concretas ficam em src/main/adapters.

import type {
  Area,
  Block,
  CardState,
  Id,
  Link,
  LocalConfig,
  NoteContent,
  NoteMeta,
  Rating,
  Review,
  StudyCardMeta,
  StudySettings
} from './model'

export interface FileStat {
  fileName: string
  mtimeMs: number
  size: number
}

export interface NoteRepository {
  /** Lista barata (sem ler conteúdo): a releitura só lê o que mudou de data ou tamanho. */
  stats(): Promise<FileStat[]>
  /** Conteúdo cru do arquivo; null se não existe mais. */
  read(fileName: string): Promise<string | null>
  write(note: NoteContent): Promise<void>
  remove(fileName: string): Promise<void>
}

export interface EntityRepository<T extends { id: Id }> {
  list(): Promise<T[]>
  write(entity: T): Promise<void>
  remove(id: Id): Promise<void>
}

/** O que foi excluído e como restaurar (.noteplot/trash/<id>/). */
export type TrashEntry =
  | { id: Id; deletedAt: string; kind: 'note'; note: NoteMeta; links: Link[] }
  | { id: Id; deletedAt: string; kind: 'block'; block: Block; noteIds: Id[] }
  /** As notas de dentro ficam onde estão: só o retângulo colorido vai para a lixeira. */
  | { id: Id; deletedAt: string; kind: 'area'; area: Area }

/** Lixeira dentro da pasta: excluir copia para cá antes de remover o original. */
export interface TrashRepository {
  put(entry: TrashEntry, content?: string): Promise<void>
  get(id: Id): Promise<{ entry: TrashEntry; content: string | null } | null>
  /** Tudo o que está na lixeira, do mais recente para o mais antigo. Ignora entradas quebradas. */
  list(): Promise<TrashEntry[]>
  remove(id: Id): Promise<void>
}

/** Uma versão antiga do texto de uma nota (.noteplot/history/<noteId>/<id>.txt). */
export interface NoteVersion {
  /** Nome do arquivo sem a extensão: data da gravação + hash do texto. */
  id: string
  /** Quando a versão foi guardada (ISO). */
  savedAt: string
}

/**
 * Histórico de versões: o texto que ia ser sobrescrito é guardado antes, em .txt puro, legível fora
 * do app. Cada versão é criada uma vez e nunca editada.
 */
export interface HistoryRepository {
  add(noteId: Id, savedAt: Date, text: string): Promise<NoteVersion>
  /** Versões da nota, da mais recente para a mais antiga. */
  list(noteId: Id): Promise<NoteVersion[]>
  read(noteId: Id, versionId: string): Promise<string | null>
  remove(noteId: Id, versionId: string): Promise<void>
  /** Apaga o histórico inteiro da nota (só ao esvaziar a lixeira). */
  removeAll(noteId: Id): Promise<void>
}

export interface MetadataRepository {
  notes: EntityRepository<NoteMeta>
  blocks: EntityRepository<Block>
  links: EntityRepository<Link>
  areas: EntityRepository<Area>
  trash: TrashRepository
  history: HistoryRepository
}

export interface LocalConfigStore {
  load(): Promise<LocalConfig>
  save(config: LocalConfig): Promise<void>
}

export type FolderChange =
  | { kind: 'note'; fileName: string }
  | { kind: 'meta'; fileName: string }
  /** Uma IA gravou comandos em .noteplot/ai/commands.json. */
  | { kind: 'ai' }
  /** Releitura periódica de segurança, para sistemas de arquivos sem eventos confiáveis. */
  | { kind: 'rescan' }

export type Unsubscribe = () => void

export interface FolderWatcher {
  watch(folder: string, onChange: (change: FolderChange) => void): Unsubscribe
}

export interface AiCommandFile {
  raw: string
  mtimeMs: number
}

/**
 * Por onde uma IA fala com o app: arquivos em .noteplot/ai/. A IA só precisa ler e gravar arquivos
 * (há ferramentas sem "apagar"), então o arquivo de comandos é sobrescrito, nunca removido.
 */
export interface AiChannel {
  readCommands(): Promise<AiCommandFile | null>
  /** Última resposta gravada; é ela que diz, depois de reabrir o app, o que já foi executado. */
  readResult(): Promise<string | null>
  writeResult(json: string): Promise<void>
  /** Mapa da pasta para a IA. Só muda durante uma sessão: a pasta pode estar em sync. */
  writeBoard(json: string): Promise<void>
  /** Manual do protocolo. Só grava se o conteúdo mudou. */
  writeGuide(markdown: string): Promise<void>
}

/** Documento no índice de texto: título com peso maior que o corpo. */
export interface IndexedDoc {
  id: Id
  title: string
  body: string
}

export interface TextHit {
  id: Id
  score: number
  /** Termos do documento que casaram (já normalizados), para destacar. */
  terms: string[]
}

export interface TextIndex {
  upsert(doc: IndexedDoc): void
  remove(id: Id): void
  search(text: string): TextHit[]
}

/** Gera vetores de significado. Vetores saem normalizados (produto escalar = cosseno). */
export interface Embedder {
  readonly modelId: string
  /** Carrega (e, se preciso, baixa) o modelo; `onProgress` vai de 0 a 1. */
  prepare(onProgress: (progress: number) => void): Promise<void>
  embedPassages(texts: string[]): Promise<number[][]>
  embedQuery(text: string): Promise<number[]>
}

export interface StoredEmbedding {
  hash: string
  vector: number[]
}

/** Cache de vetores local à máquina (nunca na pasta de notas). */
export interface EmbeddingStore {
  load(modelId: string): Promise<Map<Id, StoredEmbedding>>
  save(modelId: string, entries: Map<Id, StoredEmbedding>): Promise<void>
}

/** Algoritmo de repetição espaçada (FSRS no app). Determinístico: mesmo histórico, mesmo estado. */
export interface Scheduler {
  empty(now: Date): CardState
  next(state: CardState, rating: Rating, now: Date): CardState
  /** Chance estimada (0–1) de lembrar agora; 0 para card novo. */
  retrievability(state: CardState, now: Date): number
}

/** Histórico de revisões: um arquivo por revisão. */
export interface ReviewRepository {
  list(): Promise<Review[]>
  add(review: Review): Promise<void>
  /** Só para desfazer a revisão que acabou de ser feita nesta máquina. */
  remove(review: Review): Promise<void>
}

export interface StudyRepository {
  cards: EntityRepository<StudyCardMeta>
  reviews: ReviewRepository
  settings: {
    load(): Promise<StudySettings | null>
    save(settings: StudySettings): Promise<void>
  }
}

/** O baralho cifrado como o servidor o guarda. */
export interface RemoteDeck {
  sealed: string
  fingerprint: string
  updatedAt: string
}

export interface RemoteReviewPage {
  reviews: Review[]
  /** Posição da última revisão devolvida (opaca): guarde e passe de volta em `pullReviews`. */
  cursor: number
  more: boolean
}

/**
 * O servidor de sincronização do celular (server/). O computador e o celular falam com ele pela
 * mesma interface: o baralho cifrado desce e as revisões andam nos dois sentidos.
 */
export interface SyncRemote {
  /** Confere o endereço e o token. Rejeita com SyncError. */
  ping(): Promise<void>
  /** null = nada enviado ainda; 'unchanged' = igual ao que `knownFingerprint` já tem. */
  getDeck(knownFingerprint?: string): Promise<RemoteDeck | 'unchanged' | null>
  putDeck(sealed: string, fingerprint: string): Promise<void>
  pushReviews(reviews: Review[]): Promise<void>
  pullReviews(after: number, limit?: number): Promise<RemoteReviewPage>
}

/** O que o atualizador avisa enquanto procura e baixa uma versão nova. */
export type UpdateEvent =
  | { kind: 'checking' }
  | { kind: 'available'; version: string }
  | { kind: 'not-available' }
  | { kind: 'progress'; percent: number }
  | { kind: 'downloaded'; version: string }
  | { kind: 'error'; message: string }

/** Atualização automática do app (electron-updater no app). */
export interface Updater {
  /** Procura versão nova e, se houver, já baixa. Pode rejeitar; o andamento chega por onEvent. */
  check(): Promise<void>
  /** Fecha o app e instala a versão baixada (reabrindo em seguida). */
  quitAndInstall(): void
  onEvent(listener: (event: UpdateEvent) => void): Unsubscribe
}
