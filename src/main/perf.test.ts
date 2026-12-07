// Desempenho com uma pasta grande (3 000 notas). Orçamentos folgados: pegam regressões, não micro-otimizam.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createBoard, summarizeSnapshot, type NoteView } from '../core/board'
import { createSearch } from '../core/search'
import { createStudy } from '../core/studyService'
import { memoryStudy } from '../core/testing/memory'
import { createUlid } from '../core/ulid'
import { fsMetadata } from './adapters/FsEntityRepository'
import { FsrsScheduler } from './adapters/FsrsScheduler'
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

/**
 * O menor tempo de algumas rodadas, para operações que podem se repetir sem efeito. No CI, outro
 * arquivo de teste roda ao lado e um pico de disputa pode multiplicar uma medida isolada; o mínimo
 * mostra o custo da operação, e uma regressão de verdade deixa todas as rodadas lentas.
 */
async function fastest<T>(runs: number, fn: () => Promise<T> | T): Promise<[T, number]> {
  let best = await time(fn)
  for (let i = 1; i < runs; i++) {
    const next = await time(fn)
    if (next[1] < best[1]) best = next
  }
  return best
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
    const [, reloadMs] = await fastest(3, () => board.reload())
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
    const [, categoryMs] = await time(() => board.addNoteCategory('N6', 'B3'))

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
    const [reload, reloadMs] = await fastest(3, () => board.reload())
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

describe('desempenho da tinta da memória (3 000 cards com histórico, FSRS de verdade)', () => {
  it('o mapa sai em poucos milissegundos depois do primeiro cálculo', async () => {
    const DAY = 86_400_000
    const start = new Date(2026, 0, 1, 12).getTime()
    // Histórico gravado direto no repositório: 6 000 chamadas a review() medem outra coisa.
    const repo = memoryStudy()
    const notes = Array.from({ length: NOTES }, (_, i): NoteView => ({
      id: `N${String(i).padStart(5, '0')}`,
      fileName: `n${i}.txt`,
      title: `nota ${i}`,
      text: 'x',
      hash: 'h',
      words: 1,
      checks: null,
      position: { x: 0, y: 0 },
      categoryIds: [],
      tags: [],
      createdAt: '',
      updatedAt: '',
      color: null,
      icon: null,
      highlightDate: null,
      space: 'study'
    }))
    for (const n of notes) {
      repo.cards.items.set(n.id, {
        id: n.id,
        addedAt: new Date(start).toISOString(),
        suspended: false,
        buriedUntil: null
      })
      for (const [k, day] of [0, 3].entries()) {
        const id = `${n.id}-${k}`
        repo.reviews.items.set(id, {
          id,
          noteId: n.id,
          at: new Date(start + day * DAY).toISOString(),
          rating: 3,
          durationMs: 1000,
          contentHash: 'h',
          installId: 'perf'
        })
      }
    }
    const study = createStudy({
      repo,
      scheduler: (settings) => new FsrsScheduler(settings.retention),
      newId: () => 'nunca',
      now: () => new Date(start + 23 * DAY),
      installId: 'perf'
    })
    await study.load(notes)

    const [first, coldMs] = await time(() => study.memory(notes))
    const [, warmMs] = await time(() => study.memory(notes))
    console.log(`tinta: primeiro ${coldMs.toFixed(1)} ms, depois ${warmMs.toFixed(1)} ms`)

    expect(Object.keys(first).length).toBe(NOTES)
    expect(warmMs).toBeLessThan(25)
    expect(coldMs).toBeLessThan(500)
  })
})
