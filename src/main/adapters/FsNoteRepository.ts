import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { NoteContent } from '../../core/model'
import type { FileStat, NoteRepository } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'
import { assertPlainFileName } from './safeName'

export class FsNoteRepository implements NoteRepository {
  constructor(private readonly folder: string) {}

  async stats(): Promise<FileStat[]> {
    const entries = await readdir(this.folder, { withFileTypes: true })
    const names = entries
      .filter((e) => e.isFile() && /\.txt$/i.test(e.name) && !e.name.startsWith('.'))
      .map((e) => e.name)
    const stats = await Promise.all(
      names.map(async (fileName) => {
        try {
          const s = await stat(join(this.folder, fileName))
          return { fileName, mtimeMs: s.mtimeMs, size: s.size }
        } catch {
          return null // apagado entre o readdir e o stat
        }
      })
    )
    return stats.filter((s): s is FileStat => s !== null)
  }

  async read(fileName: string): Promise<string | null> {
    assertPlainFileName(fileName)
    try {
      return await readFile(join(this.folder, fileName), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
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
