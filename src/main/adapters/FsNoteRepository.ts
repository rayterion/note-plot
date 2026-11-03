import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { NoteContent } from '../../core/model'
import type { NoteRepository } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'
import { assertPlainFileName } from './safeName'

export class FsNoteRepository implements NoteRepository {
  constructor(private readonly folder: string) {}

  async list(): Promise<NoteContent[]> {
    const entries = await readdir(this.folder, { withFileTypes: true })
    const names = entries
      .filter((e) => e.isFile() && /\.txt$/i.test(e.name) && !e.name.startsWith('.'))
      .map((e) => e.name)
    return Promise.all(
      names.map(async (fileName) => ({
        fileName,
        text: await readFile(join(this.folder, fileName), 'utf8')
      }))
    )
  }

  async write({ fileName, text }: NoteContent): Promise<void> {
    assertPlainFileName(fileName)
    await writeFileAtomic(join(this.folder, fileName), text)
  }

  async remove(fileName: string): Promise<void> {
    assertPlainFileName(fileName)
    await rm(join(this.folder, fileName), { force: true })
  }
}
