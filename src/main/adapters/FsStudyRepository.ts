import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { isReview, isStudyCardMeta, isStudySettings } from '../../core/guards'
import type { Review, StudySettings } from '../../core/model'
import type { ReviewRepository, StudyRepository } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'
import { FsEntityRepository, type OnInvalid } from './FsEntityRepository'

const SAFE_ID = /^[A-Za-z0-9_-]+$/

function safe(id: string): string {
  if (!SAFE_ID.test(id)) throw new Error(`Id inválido para nome de arquivo: ${id}`)
  return id
}

async function listDir(dir: string): Promise<string[]> {
  try {
    return await readdir(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

/** Uma revisão por arquivo: as duas máquinas só criam arquivos novos, nunca disputam o mesmo. */
class FsReviewRepository implements ReviewRepository {
  constructor(
    private readonly dir: string,
    private readonly onInvalid: OnInvalid
  ) {}

  async list(): Promise<Review[]> {
    const reviews: Review[] = []
    for (const noteId of await listDir(this.dir)) {
      if (noteId.startsWith('.')) continue
      for (const name of await listDir(join(this.dir, noteId))) {
        if (!name.endsWith('.json') || name.startsWith('.')) continue
        const file = join(this.dir, noteId, name)
        try {
          const value: unknown = JSON.parse(await readFile(file, 'utf8'))
          if (isReview(value)) reviews.push(value)
          else this.onInvalid(file, 'formato inválido')
        } catch (error) {
          this.onInvalid(file, error)
        }
      }
    }
    return reviews
  }

  async add(review: Review): Promise<void> {
    await writeFileAtomic(this.path(review), JSON.stringify(review, null, 2) + '\n')
  }

  async remove(review: Review): Promise<void> {
    await rm(this.path(review), { force: true })
  }

  private path(review: Review): string {
    return join(this.dir, safe(review.noteId), `${safe(review.id)}.json`)
  }
}

export function fsStudy(folder: string, onInvalid: OnInvalid = () => {}): StudyRepository {
  const root = join(folder, '.noteplot')
  const settingsFile = join(root, 'settings', 'study.json')
  return {
    cards: new FsEntityRepository(join(root, 'study'), isStudyCardMeta, onInvalid),
    reviews: new FsReviewRepository(join(root, 'reviews'), onInvalid),
    settings: {
      async load(): Promise<StudySettings | null> {
        try {
          const value: unknown = JSON.parse(await readFile(settingsFile, 'utf8'))
          return isStudySettings(value) ? value : null
        } catch {
          return null
        }
      },
      save: (settings) => writeFileAtomic(settingsFile, JSON.stringify(settings, null, 2) + '\n')
    }
  }
}
