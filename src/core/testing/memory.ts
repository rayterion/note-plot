// Repositórios em memória para testes do núcleo.

import type { Id, NoteContent } from '../model'
import { fold } from '../fold'
import type {
  EntityRepository,
  IndexedDoc,
  MetadataRepository,
  NoteRepository,
  TextHit,
  TextIndex
} from '../ports'

export class MemoryNoteRepository implements NoteRepository {
  files = new Map<string, string>()

  async list(): Promise<NoteContent[]> {
    return [...this.files].map(([fileName, text]) => ({ fileName, text }))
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

export function memoryMetadata() {
  return {
    notes: new MemoryEntityRepository(),
    blocks: new MemoryEntityRepository(),
    links: new MemoryEntityRepository()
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
