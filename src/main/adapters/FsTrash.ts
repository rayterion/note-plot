import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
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
    let entry: TrashEntry
    try {
      entry = JSON.parse(await readFile(join(dir, 'entry.json'), 'utf8')) as TrashEntry
    } catch {
      return null
    }
    if (entry.kind !== 'note') return { entry, content: null }
    assertPlainFileName(entry.note.fileName)
    const content = await readFile(join(dir, entry.note.fileName), 'utf8').catch(() => null)
    return { entry, content }
  }

  async remove(id: Id): Promise<void> {
    await rm(this.dir(id), { recursive: true, force: true })
  }

  private dir(id: Id): string {
    if (!SAFE_ID.test(id)) throw new Error(`Id inválido para a lixeira: ${id}`)
    return join(this.root, id)
  }
}
