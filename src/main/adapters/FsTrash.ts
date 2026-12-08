import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { isArea } from '../../core/guards'
import type { Id } from '../../core/model'
import type { TrashEntry, TrashRepository } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'
import { assertPlainFileName } from './safeName'

const SAFE_ID = /^[A-Za-z0-9_-]+$/

/**
 * Lixeira dentro da pasta de notas: `.noteplot/trash/<id>/entry.json` + o .txt com o nome original
 * (dá para recuperar à mão, fora do app). Fica fora da raiz, então não aparece como nota.
 */
export class FsTrash implements TrashRepository {
  private readonly root: string

  constructor(folder: string) {
    this.root = join(folder, '.noteplot', 'trash')
  }

  async put(entry: TrashEntry, content?: string): Promise<void> {
    const dir = this.dir(entry.id)
    if (entry.kind === 'note') {
      assertPlainFileName(entry.note.fileName)
      await writeFileAtomic(join(dir, entry.note.fileName), content ?? '')
    }
    await writeFileAtomic(join(dir, 'entry.json'), JSON.stringify(entry, null, 2) + '\n')
  }

  async get(id: Id): Promise<{ entry: TrashEntry; content: string | null } | null> {
    const dir = this.dir(id)
    const entry = await this.readEntry(id)
    if (!entry) return null
    if (entry.kind !== 'note') return { entry, content: null }
    assertPlainFileName(entry.note.fileName)
    const content = await readFile(join(dir, entry.note.fileName), 'utf8').catch(() => null)
    return { entry, content }
  }

  async list(): Promise<TrashEntry[]> {
    const dirs = await readdir(this.root, { withFileTypes: true }).catch(() => [])
    const entries = await Promise.all(
      dirs.filter((d) => d.isDirectory() && SAFE_ID.test(d.name)).map((d) => this.readEntry(d.name))
    )
    return entries
      .filter((e): e is TrashEntry => e !== null)
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt) || b.id.localeCompare(a.id))
  }

  async remove(id: Id): Promise<void> {
    await rm(this.dir(id), { recursive: true, force: true })
  }

  /** A pasta é a chave: o id da entrada é sempre o nome dela (mesmo num entry.json copiado à mão). */
  private async readEntry(id: Id): Promise<TrashEntry | null> {
    try {
      const raw = JSON.parse(await readFile(join(this.dir(id), 'entry.json'), 'utf8')) as unknown
      return isTrashEntry(raw) ? { ...raw, id } : null
    } catch {
      return null
    }
  }

  private dir(id: Id): string {
    if (!SAFE_ID.test(id)) throw new Error(`Id inválido para a lixeira: ${id}`)
    return join(this.root, id)
  }
}

function isTrashEntry(raw: unknown): raw is TrashEntry {
  if (typeof raw !== 'object' || raw === null) return false
  const e = raw as Record<string, unknown>
  if (typeof e['deletedAt'] !== 'string') return false
  if (e['kind'] === 'note') {
    const note = e['note'] as Record<string, unknown> | undefined
    return typeof note?.['id'] === 'string' && typeof note['fileName'] === 'string'
  }
  if (e['kind'] === 'block') {
    const block = e['block'] as Record<string, unknown> | undefined
    return typeof block?.['id'] === 'string' && Array.isArray(e['noteIds'])
  }
  if (e['kind'] === 'area') return isArea(e['area'])
  return false
}
