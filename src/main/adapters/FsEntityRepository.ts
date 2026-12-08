import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { isArea, isBlock, isLink, isNoteMeta } from '../../core/guards'
import type { Id } from '../../core/model'
import type { EntityRepository, MetadataRepository } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'
import { FsHistory } from './FsHistory'
import { FsTrash } from './FsTrash'

const SAFE_ID = /^[A-Za-z0-9_-]+$/

export type OnInvalid = (file: string, reason: unknown) => void

/** Um arquivo `<id>.json` por entidade. Arquivos inválidos são ignorados e mantidos no disco. */
export class FsEntityRepository<T extends { id: Id }> implements EntityRepository<T> {
  constructor(
    private readonly dir: string,
    private readonly guard: (v: unknown) => v is T,
    private readonly onInvalid: OnInvalid = () => {}
  ) {}

  async list(): Promise<T[]> {
    let names: string[]
    try {
      names = (await readdir(this.dir)).filter((n) => n.endsWith('.json') && !n.startsWith('.'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const items: T[] = []
    for (const name of names) {
      const file = join(this.dir, name)
      try {
        const value: unknown = JSON.parse(await readFile(file, 'utf8'))
        if (this.guard(value)) items.push(value)
        else this.onInvalid(file, 'formato inválido')
      } catch (error) {
        this.onInvalid(file, error)
      }
    }
    return items
  }

  async write(entity: T): Promise<void> {
    await writeFileAtomic(this.path(entity.id), JSON.stringify(entity, null, 2) + '\n')
  }

  async remove(id: Id): Promise<void> {
    await rm(this.path(id), { force: true })
  }

  private path(id: Id): string {
    if (!SAFE_ID.test(id)) throw new Error(`Id inválido para nome de arquivo: ${id}`)
    return join(this.dir, `${id}.json`)
  }
}

export function fsMetadata(folder: string, onInvalid?: OnInvalid): MetadataRepository {
  const root = join(folder, '.noteplot')
  return {
    notes: new FsEntityRepository(join(root, 'notes'), isNoteMeta, onInvalid),
    blocks: new FsEntityRepository(join(root, 'blocks'), isBlock, onInvalid),
    links: new FsEntityRepository(join(root, 'links'), isLink, onInvalid),
    areas: new FsEntityRepository(join(root, 'areas'), isArea, onInvalid),
    trash: new FsTrash(folder),
    history: new FsHistory(folder)
  }
}
