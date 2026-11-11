import { contentHash } from './hash'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoteView } from './board'
import type { Embedder, EmbeddingStore, StoredEmbedding } from './ports'
import { createSemanticIndex, type SemanticStatus } from './semantic'
import { normalize } from './vector'

const VOCAB = ['lampada', 'luz', 'conta', 'relatorio', 'chefe', 'pao', 'leite', 'agua', 'pia']

/** Embedder falso: saco de palavras sobre um vocabulário fixo. */
class FakeEmbedder implements Embedder {
  readonly modelId = 'fake-1'
  passages: string[][] = []
  prepared = 0
  fail = false
  prepare = vi.fn(async (onProgress: (p: number) => void) => {
    this.prepared++
    onProgress(0.5)
    onProgress(1)
    if (this.fail) throw new Error('sem rede')
  })
  private vec(text: string): number[] {
    const words = text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/[^a-z]+/)
    return normalize([...VOCAB.map((w): number => (words.includes(w) ? 1 : 0)), 0.01])
  }
  async embedPassages(texts: string[]) {
    this.passages.push(texts)
    return texts.map((t) => this.vec(t))
  }
  async embedQuery(text: string) {
    return this.vec(text)
  }
}

class MemoryStore implements EmbeddingStore {
  saved: { modelId: string; entries: Map<string, StoredEmbedding> } | null = null
  constructor(
    public initial: { modelId: string; entries: Map<string, StoredEmbedding> } | null = null
  ) {}
  async load(modelId: string) {
    return this.initial?.modelId === modelId ? new Map(this.initial.entries) : new Map()
  }
  async save(modelId: string, entries: Map<string, StoredEmbedding>) {
    this.saved = { modelId, entries: new Map(entries) }
  }
}

function note(id: string, text: string): NoteView {
  return {
    id,
    fileName: `${id}.txt`,
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '',
    updatedAt: '',
    text,
    title: text.split('\n')[0]!,
    hash: contentHash(text),
    words: text.split(/\s+/).filter(Boolean).length,
    checks: null,
    color: null,
    icon: null,
    highlightDate: null,
    space: 'notes'
  }
}

const notes = [
  note('N1', 'Trocar lâmpada\nda cozinha, luz fraca'),
  note('N2', 'Relatório mensal\npara o chefe'),
  note('N3', 'Comprar pão e leite')
]

let embedder: FakeEmbedder
let store: MemoryStore
let statuses: SemanticStatus[]

beforeEach(() => {
  embedder = new FakeEmbedder()
  store = new MemoryStore()
  statuses = []
})

const make = (over = {}) =>
  createSemanticIndex({
    embedder,
    store,
    onStatus: (s) => statuses.push(s),
    minScore: 0.3,
    margin: 0.5,
    limit: 5,
    batchSize: 2,
    ...over
  })

describe('sync', () => {
  it('embeds every note, in batches', async () => {
    const index = make()
    await index.sync(notes)
    expect(embedder.passages.map((b) => b.length)).toEqual([2, 1])
  })

  it('reports model loading, indexing progress and ready', async () => {
    await make().sync(notes)
    expect(statuses[0]).toEqual({ state: 'loading-model', progress: 0 })
    expect(statuses).toContainEqual({ state: 'loading-model', progress: 0.5 })
    expect(statuses).toContainEqual({ state: 'indexing', done: 2, total: 3 })
    expect(statuses.at(-1)).toEqual({ state: 'ready', count: 3 })
  })

  it('prepares the model once', async () => {
    const index = make()
    await index.sync(notes)
    await index.sync(notes)
    expect(embedder.prepared).toBe(1)
  })

  it('embeds the title together with the content', async () => {
    await make().sync([{ ...notes[0]!, title: 'Iluminação', text: 'trocar lâmpada' }])
    expect(embedder.passages).toEqual([['Iluminação\ntrocar lâmpada']])
  })

  it('re-embeds a note whose title changed even if the text did not', async () => {
    const index = make()
    await index.sync(notes)
    embedder.passages = []

    await index.sync([{ ...notes[0]!, title: 'Outro título' }, notes[1]!, notes[2]!])

    expect(embedder.passages.flat()).toHaveLength(1)
  })

  it('only embeds notes whose text changed', async () => {
    const index = make()
    await index.sync(notes)
    embedder.passages = []

    const edited = { ...notes[1]!, text: 'Relatório anual', hash: contentHash('Relatório anual') }
    await index.sync([notes[0]!, edited, notes[2]!])

    expect(embedder.passages).toEqual([[`${edited.title}\nRelatório anual`]])
  })

  it('reuses vectors saved by a previous session for the same model', async () => {
    await make().sync(notes)
    const reopened = new MemoryStore(store.saved)
    embedder.passages = []

    await make({ store: reopened }).sync(notes)

    expect(embedder.passages).toEqual([])
  })

  it('ignores vectors saved for another model', async () => {
    await make().sync(notes)
    const other = new MemoryStore({ ...store.saved!, modelId: 'outro-modelo' })
    embedder.passages = []

    await make({ store: other }).sync(notes)

    expect(embedder.passages.flat()).toHaveLength(3)
  })

  it('forgets removed notes', async () => {
    const index = make()
    await index.sync(notes)

    await index.sync([notes[0]!])

    expect([...store.saved!.entries.keys()]).toEqual(['N1'])
  })

  it('becomes unavailable when the model cannot load, without throwing', async () => {
    embedder.fail = true
    const index = make()

    await expect(index.sync(notes)).resolves.toBeUndefined()

    expect(statuses.at(-1)).toMatchObject({ state: 'unavailable' })
    await expect(index.search('lampada')).resolves.toEqual([])
  })

  it('a sync requested while another runs is applied afterwards', async () => {
    const index = make()
    const first = index.sync(notes)
    const second = index.sync([...notes, note('N4', 'Pia vazando, água')])
    await Promise.all([first, second])

    expect(store.saved!.entries.has('N4')).toBe(true)
  })
})

describe('search', () => {
  it('finds notes by meaning, best first', async () => {
    const index = make()
    await index.sync(notes)

    const hits = await index.search('luz da lâmpada')

    expect(hits[0]?.id).toBe('N1')
  })

  it('drops weak matches (below minScore or too far from the best)', async () => {
    const index = make({ minScore: 0.3, margin: 0.05 })
    await index.sync(notes)

    expect((await index.search('lampada')).map((h) => h.id)).toEqual(['N1'])
  })

  it('respects the limit', async () => {
    const many = Array.from({ length: 10 }, (_, i) => note(`N${i}`, 'lâmpada'))
    const index = make({ limit: 3 })
    await index.sync(many)

    expect(await index.search('lampada')).toHaveLength(3)
  })

  it('returns nothing before any note is indexed', async () => {
    await expect(make().search('lampada')).resolves.toEqual([])
  })
})

it('a note with only a title is embedded as just the title (no stray line break)', async () => {
  const embedder = new FakeEmbedder()
  const index = createSemanticIndex({
    embedder,
    store: new MemoryStore(),
    onStatus: () => {},
    minScore: 0,
    margin: 1,
    limit: 5
  })
  await index.sync([{ ...note('N1', ''), title: 'Comprar pão' }])
  expect(embedder.passages).toEqual([['Comprar pão']])
})
