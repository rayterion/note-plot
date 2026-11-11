import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { parseVersionId, versionId } from '../../core/history'
import type { Id } from '../../core/model'
import type { HistoryRepository, NoteVersion } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'

const SAFE_ID = /^[A-Za-z0-9_-]+$/

/**
 * Histórico de versões dentro da pasta de notas: `.noteplot/history/<noteId>/<data>_<hash>.txt`.
 * Texto puro, legível fora do app. Fica fora da raiz, então não aparece como nota.
 */
export class FsHistory implements HistoryRepository {
  private readonly root: string

  constructor(folder: string) {
    this.root = join(folder, '.noteplot', 'history')
  }

  async add(noteId: Id, savedAt: Date, text: string): Promise<NoteVersion> {
    const id = versionId(savedAt, text)
    await writeFileAtomic(this.file(noteId, id), text)
    return { id, savedAt: savedAt.toISOString() }
  }

  async list(noteId: Id): Promise<NoteVersion[]> {
    const names = await readdir(this.dir(noteId)).catch(() => [] as string[])
    return names
      .filter((n) => n.endsWith('.txt') && !n.startsWith('.'))
      .flatMap((n) => parseVersionId(n.slice(0, -'.txt'.length)) ?? [])
      .sort((a, b) => b.id.localeCompare(a.id))
  }

  async read(noteId: Id, id: string): Promise<string | null> {
    try {
      return await readFile(this.file(noteId, id), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  async remove(noteId: Id, id: string): Promise<void> {
    await rm(this.file(noteId, id), { force: true })
  }

  async removeAll(noteId: Id): Promise<void> {
    await rm(this.dir(noteId), { recursive: true, force: true })
  }

  private dir(noteId: Id): string {
    if (!SAFE_ID.test(noteId)) throw new Error(`Id inválido para o histórico: ${noteId}`)
    return join(this.root, noteId)
  }

  /** Só nomes no formato de versão: nada de subir ou descer pastas com um id forjado. */
  private file(noteId: Id, id: string): string {
    if (!parseVersionId(id)) throw new Error(`Versão inválida: ${id}`)
    return join(this.dir(noteId), `${id}.txt`)
  }
}
