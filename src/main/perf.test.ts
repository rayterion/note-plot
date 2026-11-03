// Desempenho com uma pasta grande (3 000 notas). Orçamentos folgados: pegam regressões, não micro-otimizam.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createBoard, summarizeSnapshot } from '../core/board'
import { createSearch } from '../core/search'
import { createUlid } from '../core/ulid'
import { fsMetadata } from './adapters/FsEntityRepository'
import { FsNoteRepository } from './adapters/FsNoteRepository'
import { MiniSearchIndex } from './adapters/MiniSearchIndex'
import { useTempDir } from './adapters/testing'

const NOTES = 3000
const BLOCKS = 20
const LINKS = 500
const WORDS =
  'lâmpada conta luz relatório chefe pão leite água pia reunião projeto viagem livro filme código'.split(
    ' '
  )

const tempDir = useTempDir()

async function seed(folder: string) {
  const meta = join(folder, '.noteplot')
  await Promise.all(
    ['notes', 'blocks', 'links'].map((d) => mkdir(join(meta, d), { recursive: true }))
  )
  const stamp = new Date().toISOString()
  for (let b = 0; b < BLOCKS; b++) {
    await writeFile(
      join(meta, 'blocks', `B${b}.json`),
      JSON.stringify({
        id: `B${b}`,
        name: `Categoria ${b}`,
        position: { x: b * 2000, y: 0 },
        color: '#000'
      })
    )
  }
  const writes: Promise<void>[] = []
  for (let i = 0; i < NOTES; i++) {
    const id = `N${i}`
    const fileName = `${id}-nota.txt`
    const text =
      `Nota ${i} ${WORDS[i % WORDS.length]}\n` +
      Array.from({ length: 60 }, (_, k) => WORDS[(i + k) % WORDS.length]).join(' ')
    writes.push(writeFile(join(folder, fileName), text))
    writes.push(
      writeFile(
        join(meta, 'notes', `${id}.json`),
        JSON.stringify({
          id,
          fileName,
          // Formato atual (título no metadado): mede o uso normal, não a migração de uma vez só.
          title: `Nota ${i}`,
          position: { x: (i % 60) * 240, y: Math.floor(i / 60) * 180 + 200 },
          categoryId: i % 3 === 0 ? null : `B${i % BLOCKS}`,
          tags: [],
          createdAt: stamp,
          updatedAt: stamp
        })
      )
    )
  }
  for (let l = 0; l < LINKS; l++) {
    writes.push(
      writeFile(
        join(meta, 'links', `L${l}.json`),
        JSON.stringify({ id: `L${l}`, fromNoteId: `N${l}`, toNoteId: `N${l + 1000}` })
      )
    )
  }
  await Promise.all(writes)
}

async function time<T>(fn: () => Promise<T> | T): Promise<[T, number]> {
  const t0 = performance.now()
  const r = await fn()
  return [r, performance.now() - t0]
}

describe(`desempenho com ${NOTES} notas`, () => {
  it('abre, relê, busca e move dentro do orçamento', async () => {
    const folder = await tempDir()
    await seed(folder)
    const board = createBoard({
      notes: new FsNoteRepository(folder),
      meta: fsMetadata(folder),
      newId: createUlid(),
      now: () => new Date()
    })

    const [snapshot, loadMs] = await time(() => board.load())
    const [, reloadMs] = await time(() => board.reload())
    const search = createSearch(new MiniSearchIndex())
    const [, firstSearchMs] = await time(() => search.query('lamp', snapshot, new Date()))
    const queries = [
      'lâmpada',
      'relatorio chefe',
      'cat:categoria tag:x',
      'viagem livro',
      'data:hoje'
    ]
    const searchTimes: number[] = []
    for (const q of queries) {
      const [r, ms] = await time(() => search.query(q, board.snapshot(), new Date()))
      console.log(q, ms.toFixed(1), 'ms', r.results.length, 'resultados')
      searchTimes.push(ms)
    }
    const [, moveMs] = await time(() => board.moveNote('N5', { x: 100_000, y: 100_000 }))
    const [, categoryMs] = await time(() => board.setNoteCategory('N6', 'B3'))

    console.table({
      load: loadMs,
      reload: reloadMs,
      firstSearch: firstSearchMs,
      searchMax: Math.max(...searchTimes),
      move: moveMs,
      setCategory: categoryMs
    })
    expect(snapshot.notes).toHaveLength(NOTES)
    expect(loadMs).toBeLessThan(5000)
    expect(reloadMs).toBeLessThan(3000)
    expect(firstSearchMs).toBeLessThan(3000)
    expect(Math.max(...searchTimes)).toBeLessThan(150)
    expect(moveMs).toBeLessThan(200)
    expect(categoryMs).toBeLessThan(200)
  }, 60_000)
})

describe('desempenho com arquivos grandes (3 000 pequenas + 200 de ~5 mil palavras)', () => {
  it('releitura sem mudanças não relê nada; a janela recebe só resumos', async () => {
    const folder = await tempDir()
    await seed(folder)
    const big =
      'Prompt grande\n' + Array.from({ length: 5000 }, (_, k) => WORDS[k % WORDS.length]).join(' ')
    const meta = join(folder, '.noteplot', 'notes')
    await Promise.all(
      Array.from({ length: 200 }, async (_, i) => {
        const id = `G${i}`
        const fileName = `${id}-grande.txt`
        await writeFile(join(folder, fileName), big)
        await writeFile(
          join(meta, `${id}.json`),
          JSON.stringify({
            id,
            fileName,
            position: { x: i * 240, y: -2000 },
            categoryId: null,
            tags: [],
            createdAt: '',
            updatedAt: ''
          })
        )
      })
    )
    const board = createBoard({
      notes: new FsNoteRepository(folder),
      meta: fsMetadata(folder),
      newId: createUlid(),
      now: () => new Date()
    })

    const [snapshot, loadMs] = await time(() => board.load())
    const [reload, reloadMs] = await time(() => board.reload())
    const summary = summarizeSnapshot(snapshot)
    const summaryBytes = JSON.stringify(summary).length
    const fullBytes = snapshot.notes.reduce((n, note) => n + note.text.length, 0)
    const bigSummaryBytes = JSON.stringify(summary.notes.find((n) => n.id === 'G0')).length
    const bigTextBytes = big.length
    const search = createSearch(new MiniSearchIndex())
    await time(() => search.query('prompt', snapshot, new Date()))
    const [, searchMs] = await time(() =>
      search.query('prompt grande', board.snapshot(), new Date())
    )

    console.table({
      load: loadMs,
      reloadUnchanged: reloadMs,
      search: searchMs,
      summaryMB: summaryBytes / 1e6,
      fullTextMB: fullBytes / 1e6,
      bigNoteSummaryKB: bigSummaryBytes / 1e3,
      bigNoteTextKB: bigTextBytes / 1e3
    })
    expect(snapshot.notes).toHaveLength(NOTES + 200)
    expect(reload.changed).toBe(false)
    expect(reloadMs).toBeLessThan(1500)
    // Cada nota grande vira um resumo de menos de 1 KB, por maior que seja o arquivo.
    expect(bigSummaryBytes).toBeLessThan(1000)
    expect(summaryBytes).toBeLessThan(fullBytes)
    expect(searchMs).toBeLessThan(150)
  }, 120_000)
})
