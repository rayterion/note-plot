import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { AiChannel, AiCommandFile } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** Arquivos de .noteplot/ai/, a caixa de correio entre a IA e o app. */
export class FsAiChannel implements AiChannel {
  private readonly root: string

  constructor(folder: string) {
    this.root = join(folder, '.noteplot', 'ai')
  }

  async readCommands(): Promise<AiCommandFile | null> {
    const path = join(this.root, 'commands.json')
    const raw = await readIfExists(path)
    if (raw === null) return null
    return { raw, mtimeMs: (await stat(path)).mtimeMs }
  }

  readResult(): Promise<string | null> {
    return readIfExists(join(this.root, 'result.json'))
  }

  writeResult(json: string): Promise<void> {
    return writeFileAtomic(join(this.root, 'result.json'), json)
  }

  writeBoard(json: string): Promise<void> {
    return writeFileAtomic(join(this.root, 'board.json'), json)
  }

  async writeGuide(markdown: string): Promise<void> {
    const path = join(this.root, 'README.md')
    if ((await readIfExists(path)) !== markdown) await writeFileAtomic(path, markdown)
  }
}
