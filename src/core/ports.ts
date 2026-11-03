// Interfaces que isolam o núcleo das dependências externas (fs, chokidar, MiniSearch, ONNX).
// As implementações concretas ficam em src/main/adapters.

import type { Block, Id, Link, LocalConfig, NoteContent, NoteMeta } from './model'

export interface NoteRepository {
  list(): Promise<NoteContent[]>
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

export interface SearchHit {
  noteId: Id
  score: number
  snippet: string
}

export interface SearchIndex {
  upsert(note: NoteContent, meta: NoteMeta | null): void
  remove(id: Id): void
  search(query: string): SearchHit[]
}
