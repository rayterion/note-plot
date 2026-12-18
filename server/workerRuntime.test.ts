// O servidor de verdade: o Worker rodando no runtime da Cloudflare (workerd, via `wrangler dev`) com um
// D1 de verdade. Pega o que o SQLite dos outros testes não pega: limites reais do D1 (parâmetros por
// consulta, consultas por lote, tamanho de linha) e o comportamento real de Request/Response.
//
// Fica desligado por padrão. Para rodar: `npm run verify:worker` (sobe o Worker local e roda isto).

import { describe, expect, it } from 'vitest'
import type { Review } from '../src/core/model'
import { downloadDeck, pullAllReviews, pushReviewsInBatches, SyncError } from '../src/core/sync'
import { seal } from '../src/core/seal'
import { HttpSyncRemote } from '../src/shared/httpSyncRemote'

const URL_ = process.env['NOTE_PLOT_WORKER_URL']
const TOKEN = process.env['NOTE_PLOT_WORKER_TOKEN'] ?? 'tok-wrangler'
const RUN = Date.now().toString(36)

const review = (n: number): Review => ({
  id: `${RUN}-${String(n).padStart(5, '0')}`,
  noteId: 'N1',
  at: '2026-11-04T09:00:00.000Z',
  rating: 3,
  durationMs: 1000,
  contentHash: 'h',
  installId: 'e2e'
})

describe.skipIf(!URL_)('Worker no runtime da Cloudflare (workerd + D1)', () => {
  const remote = () => new HttpSyncRemote({ baseUrl: URL_!, token: TOKEN })

  it('answers the ping with the right token and 401 with a wrong one', async () => {
    await expect(remote().ping()).resolves.toBeUndefined()
    await expect(
      new HttpSyncRemote({ baseUrl: URL_!, token: 'errado' }).ping()
    ).rejects.toMatchObject({ kind: 'auth' })
  })

  it('stores a multi-megabyte sealed deck (chunked across D1 rows) and returns it byte for byte', async () => {
    const sealed = await seal('linha de nota com acento ção\n'.repeat(120_000), 'frase')
    expect(sealed.length).toBeGreaterThan(3_000_000)

    await remote().putDeck(sealed, `fp-${RUN}`)
    const deck = await remote().getDeck()

    expect(deck).not.toBeNull()
    expect(deck).not.toBe('unchanged')
    expect((deck as { sealed: string }).sealed === sealed).toBe(true)
  })

  it('"unchanged" comes back through a real 304', async () => {
    await remote().putDeck('np1$pequeno', `fp2-${RUN}`)

    expect(await remote().getDeck(`fp2-${RUN}`)).toBe('unchanged')
    expect(await remote().getDeck('outro')).toMatchObject({ sealed: 'np1$pequeno' })
  })

  it('a deck sealed by the computer opens on the phone side with the same passphrase only', async () => {
    const sealed = await seal(
      JSON.stringify({ version: 1, createdAt: 'x', blocks: [], cards: [], settings: {} }),
      'frase certa'
    )
    await remote().putDeck(sealed, `fp3-${RUN}`)

    await expect(downloadDeck(remote(), 'frase errada', null)).rejects.toMatchObject({
      name: 'SyncError'
    })
    await expect(downloadDeck(remote(), 'frase certa', null)).rejects.toBeInstanceOf(SyncError) // não é um baralho válido
  })

  it('takes the biggest batch the client sends (500 reviews) within the real D1 limits', async () => {
    const batch = Array.from({ length: 500 }, (_, i) => review(i))

    await pushReviewsInBatches(remote(), batch, 500)

    const { reviews } = await pullAllReviews(remote(), 0, 1000)
    expect(batch.every((b) => reviews.some((r) => r.id === b.id))).toBe(true)
  })

  it('is idempotent against the real D1: the same batch twice adds nothing', async () => {
    const before = (await pullAllReviews(remote(), 0, 1000)).reviews.length
    const batch = Array.from({ length: 40 }, (_, i) => review(1000 + i))

    await remote().pushReviews(batch)
    await remote().pushReviews(batch)

    expect((await pullAllReviews(remote(), 0, 1000)).reviews.length).toBe(before + 40)
  })

  it('pages with a cursor and never skips or repeats a review', async () => {
    const all = (await pullAllReviews(remote(), 0, 1000)).reviews.map((r) => r.id)
    const paged: string[] = []
    let cursor = 0
    for (;;) {
      const page = await remote().pullReviews(cursor, 7)
      paged.push(...page.reviews.map((r) => r.id))
      if (!page.more) break
      cursor = page.cursor
    }

    expect(paged).toEqual(all)
    expect(new Set(paged).size).toBe(paged.length)
  })

  it('the phone app itself is served by the same Worker, with a working service worker file', async () => {
    const index = await fetch(`${URL_}/`)
    const worker = await fetch(`${URL_}/sw.js`)

    expect(index.headers.get('content-type')).toContain('text/html')
    expect(await worker.text()).toContain('self.addEventListener')
    expect((await fetch(`${URL_}/manifest.webmanifest`)).ok).toBe(true)
  })
})
