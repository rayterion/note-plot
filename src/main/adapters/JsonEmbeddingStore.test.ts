import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JsonEmbeddingStore, embeddingFileFor } from './JsonEmbeddingStore'
import { useTempDir } from './testing'

const tempDir = useTempDir()
const entries = () =>
  new Map([
    ['N1', { hash: 'a1', vector: [0.5, -0.25, 1] }],
    ['N2', { hash: 'b2', vector: [0, 0.125, -1] }]
  ])

describe('JsonEmbeddingStore', () => {
  it('starts empty', async () => {
    const dir = await tempDir()
    expect(await new JsonEmbeddingStore(join(dir, 'e.json')).load('m1')).toEqual(new Map())
  })

  it('saves and loads vectors for a model (float32 precision)', async () => {
    const dir = await tempDir()
    const store = new JsonEmbeddingStore(join(dir, 'sub', 'e.json'))

    await store.save('m1', entries())

    expect(await store.load('m1')).toEqual(entries())
  })

  it('returns nothing for another model', async () => {
    const dir = await tempDir()
    const store = new JsonEmbeddingStore(join(dir, 'e.json'))
    await store.save('m1', entries())

    expect(await store.load('m2')).toEqual(new Map())
  })

  it('stores vectors compactly (base64), not as JSON number lists', async () => {
    const dir = await tempDir()
    const file = join(dir, 'e.json')
    await new JsonEmbeddingStore(file).save('m1', entries())

    const raw = JSON.parse(await readFile(file, 'utf8'))
    expect(typeof raw.entries.N1.v).toBe('string')
  })

  it('survives a corrupt file', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'e.json'), 'lixo')
    expect(await new JsonEmbeddingStore(join(dir, 'e.json')).load('m1')).toEqual(new Map())
  })
})

describe('embeddingFileFor', () => {
  it('gives each notes folder its own file, with a safe name', () => {
    const a = embeddingFileFor('/cfg', 'G:\\notas')
    const b = embeddingFileFor('/cfg', '/media/user/G/notas')
    expect(a).not.toBe(b)
    expect(a.startsWith(join('/cfg', 'embeddings'))).toBe(true)
    expect(a).toMatch(/[0-9a-f]{16}\.json$/)
  })
})
