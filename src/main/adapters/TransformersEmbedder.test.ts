import { contentHash } from '../../core/hash'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { NoteView } from '../../core/board'
import { createSemanticIndex } from '../../core/semantic'
import { dot } from '../../core/vector'
import { MULTILINGUAL_E5_SMALL } from './models'
import { TransformersEmbedder } from './TransformersEmbedder'

// Usa o modelo já baixado em .models/ (fora do git). Sem ele, estes testes são pulados.
const MODELS_DIR = resolve('.models')
const hasModel = existsSync(
  join(MODELS_DIR, MULTILINGUAL_E5_SMALL.model, 'onnx', 'model_quantized.onnx')
)
const WORKER = new URL('./embedWorker.ts', import.meta.url)

const embedders: TransformersEmbedder[] = []
afterEach(async () => {
  await Promise.all(embedders.splice(0).map((e) => e.dispose()))
})

function make(over: Partial<ConstructorParameters<typeof TransformersEmbedder>[0]> = {}) {
  const e = new TransformersEmbedder({
    workerPath: WORKER,
    modelsDir: MODELS_DIR,
    profile: MULTILINGUAL_E5_SMALL,
    allowRemote: false,
    ...over
  })
  embedders.push(e)
  return e
}

describe('TransformersEmbedder', () => {
  it('fails to prepare a model that is not available offline', async () => {
    const e = make({ profile: { ...MULTILINGUAL_E5_SMALL, model: 'nao-existe/modelo' } })
    await expect(e.prepare(() => {})).rejects.toThrow()
  })

  it.skipIf(!hasModel)(
    'returns one normalized 384-d vector per text',
    async () => {
      const e = make()
      await e.prepare(() => {})

      const vectors = await e.embedPassages(['Trocar lâmpada', 'Comprar pão'])

      expect(vectors).toHaveLength(2)
      expect(vectors[0]).toHaveLength(384)
      expect(dot(vectors[0]!, vectors[0]!)).toBeCloseTo(1, 3)
    },
    60_000
  )

  it.skipIf(!hasModel)(
    'puts related meanings closer than unrelated ones',
    async () => {
      const e = make()
      await e.prepare(() => {})

      const q = await e.embedQuery('iluminação da casa')
      const [lamp, report] = await e.embedPassages([
        'Trocar lâmpada da cozinha',
        'Relatório mensal'
      ])

      expect(dot(q, lamp!)).toBeGreaterThan(dot(q, report!))
    },
    60_000
  )

  it.skipIf(!hasModel)('model id includes the precision, so caches do not mix', () => {
    expect(make().modelId).toBe('Xenova/multilingual-e5-small@q8')
  })
})

describe.skipIf(!hasModel)('semantic index with the real model', () => {
  const note = (id: string, text: string): NoteView => ({
    id,
    fileName: `${id}.txt`,
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '',
    updatedAt: '',
    // Título no metadado, conteúdo sem ele (como as notas de verdade).
    text: text.split('\n').slice(1).join('\n'),
    title: text.split('\n')[0]!,
    hash: contentHash(text),
    words: text.split(/\s+/).filter(Boolean).length,
    checks: null,
    color: null,
    icon: null,
    highlightDate: null,
    space: 'notes'
  })
  const notes = [
    note('LAMP', 'Trocar lâmpada\nda cozinha'),
    note('LUZ', 'Pagar conta de luz\nvence dia 10'),
    note('REL', 'Relatório mensal\nentregar sexta para o chefe'),
    note('PAO', 'Comprar pão, leite e ovos'),
    note('PIA', 'Ligar para o encanador, pia vazando'),
    note('TS', 'Estudar TypeScript generics')
  ]

  it('finds notes by meaning with the calibrated thresholds', async () => {
    const p = MULTILINGUAL_E5_SMALL
    const index = createSemanticIndex({
      embedder: make(),
      store: { load: async () => new Map(), save: async () => {} },
      onStatus: () => {},
      minScore: p.minScore,
      margin: p.margin,
      limit: p.limit
    })
    await index.sync(notes)

    const ids = async (q: string) => (await index.search(q)).map((h) => h.id)
    expect(await ids('eletricidade')).toEqual(expect.arrayContaining(['LAMP', 'LUZ']))
    expect(await ids('eletricidade')).not.toContain('PAO')
    expect((await ids('vazamento de água'))[0]).toBe('PIA')
    expect((await ids('compras do mercado'))[0]).toBe('PAO')
  }, 120_000)
})
