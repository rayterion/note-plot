// Interfaces que isolam o núcleo das dependências externas (fs, chokidar, MiniSearch, ONNX).
// As implementações concretas ficam em src/main/adapters.

import type { Block, Id, Link, LocalConfig, NoteContent, NoteMeta } from './model'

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

export interface MetadataRepository {
  notes: EntityRepository<NoteMeta>
  blocks: EntityRepository<Block>
  links: EntityRepository<Link>
}

export interface LocalConfigStore {
  load(): Promise<LocalConfig>
  save(config: LocalConfig): Promise<void>
}

export type FolderChange =
  | { kind: 'note'; fileName: string }
  | { kind: 'meta'; fileName: string }
  /** Releitura periódica de segurança, para sistemas de arquivos sem eventos confiáveis. */
  | { kind: 'rescan' }

export type Unsubscribe = () => void

export interface FolderWatcher {
  watch(folder: string, onChange: (change: FolderChange) => void): Unsubscribe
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
