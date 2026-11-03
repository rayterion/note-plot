import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Id } from '../../core/model'
import type { EmbeddingStore, StoredEmbedding } from '../../core/ports'
import { writeFileAtomic } from './atomicWrite'

interface FileFormat {
  version: 1
  model: string
  entries: Record<Id, { h: string; v: string }>
}

const encode = (v: number[]) => Buffer.from(new Float32Array(v).buffer).toString('base64')

const decode = (s: string): number[] => {
  const buf = Buffer.from(s, 'base64')
  return [...new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)]
}

/** Um arquivo por pasta de notas, na pasta local do app (userData/embeddings). */
export function embeddingFileFor(userDataDir: string, notesFolder: string): string {
  const id = createHash('sha1').update(notesFolder).digest('hex').slice(0, 16)
  return join(userDataDir, 'embeddings', `${id}.json`)
}

export class JsonEmbeddingStore implements EmbeddingStore {
  constructor(private readonly file: string) {}

  async load(modelId: string): Promise<Map<Id, StoredEmbedding>> {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8')) as FileFormat
      if (data.version !== 1 || data.model !== modelId) return new Map()
      return new Map(
        Object.entries(data.entries).map(([id, e]) => [id, { hash: e.h, vector: decode(e.v) }])
      )
    } catch {
      return new Map()
    }
  }

  async save(modelId: string, entries: Map<Id, StoredEmbedding>): Promise<void> {
    const data: FileFormat = {
      version: 1,
      model: modelId,
      entries: Object.fromEntries(
        [...entries].map(([id, e]) => [id, { h: e.hash, v: encode(e.vector) }])
      )
    }
    await writeFileAtomic(this.file, JSON.stringify(data))
  }
}
