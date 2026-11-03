// Repositórios em memória para testes do núcleo.

import type { Id, NoteContent } from '../model'
import type { EntityRepository, MetadataRepository, NoteRepository } from '../ports'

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
