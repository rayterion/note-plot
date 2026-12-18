import { beforeEach, describe, expect, it } from 'vitest'
import type { Review } from '../src/core/model'
import { createHandler, MAX_REVIEWS_PER_POST } from './handler'
import { MemorySyncStore } from './memoryStore'

const TOKEN = 'segredo-longo-de-teste'

let store: MemorySyncStore
let handle: (request: Request) => Promise<Response>

beforeEach(() => {
  store = new MemorySyncStore()
  handle = createHandler({ store, token: TOKEN, now: () => new Date('2026-11-10T12:00:00.000Z') })
})

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://sync.test${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
}

const review = (id: string, over: Partial<Review> = {}): Review => ({
  id,
  noteId: 'N1',
  at: '2026-11-04T09:00:00.000Z',
  rating: 3,
  durationMs: 1000,
  contentHash: 'h',
  installId: 'pc1',
  ...over
})

const SEALED = 'np1$600000$AAAA$BBBB$CCCC'

describe('authentication', () => {
  it('rejects every route without the token, with the same 401', async () => {
    for (const [method, path] of [
      ['GET', '/api/ping'],
      ['GET', '/api/snapshot'],
      ['PUT', '/api/snapshot'],
      ['POST', '/api/reviews'],
      ['GET', '/api/reviews']
    ] as const) {
      const res = await handle(
        new Request(`https://sync.test${path}`, {
          method,
          body: method === 'GET' ? undefined : '{}'
        })
      )
      expect(res.status, `${method} ${path}`).toBe(401)
    }
  })

  it('rejects a wrong token, a token of another length and a non-Bearer scheme', async () => {
    for (const authorization of [
      `Bearer ${TOKEN}x`,
      'Bearer x',
      TOKEN,
      `Basic ${TOKEN}`,
      'Bearer '
    ]) {
      const res = await handle(req('GET', '/api/ping', undefined, { authorization }))
      expect(res.status, authorization).toBe(401)
    }
  })

  it('refuses everything when the server has no token configured (never open by mistake)', async () => {
    const open = createHandler({ store, token: '', now: () => new Date() })

    expect(
      (await open(req('GET', '/api/ping', undefined, { authorization: 'Bearer ' }))).status
    ).toBe(401)
    expect((await open(req('GET', '/api/ping'))).status).toBe(401)
  })

  it('ping answers ok with the right token', async () => {
    const res = await handle(req('GET', '/api/ping'))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })
})

describe('routing', () => {
  it('unknown routes are 404 and wrong methods are 405', async () => {
    expect((await handle(req('GET', '/api/nada'))).status).toBe(404)
    expect((await handle(req('DELETE', '/api/snapshot'))).status).toBe(405)
    expect((await handle(req('PUT', '/api/reviews', {}))).status).toBe(405)
  })
})

describe('snapshot', () => {
  it('is 404 before anything was uploaded', async () => {
    expect((await handle(req('GET', '/api/snapshot'))).status).toBe(404)
  })

  it('stores what the desktop uploads and serves it back unchanged', async () => {
    const put = await handle(req('PUT', '/api/snapshot', { sealed: SEALED, fingerprint: 'fp1' }))
    expect(put.status).toBe(204)

    const got = await handle(req('GET', '/api/snapshot'))
    expect(got.status).toBe(200)
    expect(got.headers.get('etag')).toBe('"fp1"')
    expect(await got.json()).toEqual({
      sealed: SEALED,
      fingerprint: 'fp1',
      updatedAt: '2026-11-10T12:00:00.000Z'
    })
  })

  it('a newer upload replaces the older one', async () => {
    await handle(req('PUT', '/api/snapshot', { sealed: SEALED, fingerprint: 'fp1' }))
    await handle(req('PUT', '/api/snapshot', { sealed: `${SEALED}2`, fingerprint: 'fp2' }))

    const body = (await (await handle(req('GET', '/api/snapshot'))).json()) as { sealed: string }
    expect(body.sealed).toBe(`${SEALED}2`)
  })

  it('answers 304 when the phone already has this fingerprint', async () => {
    await handle(req('PUT', '/api/snapshot', { sealed: SEALED, fingerprint: 'fp1' }))

    const same = await handle(req('GET', '/api/snapshot', undefined, { 'if-none-match': '"fp1"' }))
    const other = await handle(req('GET', '/api/snapshot', undefined, { 'if-none-match': '"old"' }))

    expect(same.status).toBe(304)
    expect(other.status).toBe(200)
  })

  it('rejects uploads that are not sealed text, so notes can never be stored in clear', async () => {
    for (const body of [
      { sealed: '{"cards":[]}', fingerprint: 'fp' },
      { sealed: '', fingerprint: 'fp' },
      { sealed: SEALED },
      { sealed: SEALED, fingerprint: '' },
      { sealed: 42, fingerprint: 'fp' },
      null,
      []
    ]) {
      expect((await handle(req('PUT', '/api/snapshot', body))).status).toBe(400)
    }
    expect((await handle(req('GET', '/api/snapshot'))).status).toBe(404)
  })

  it('rejects broken JSON with 400 and oversized uploads with 413', async () => {
    const broken = new Request('https://sync.test/api/snapshot', {
      method: 'PUT',
      headers: { authorization: `Bearer ${TOKEN}` },
      body: '{nope'
    })
    expect((await handle(broken)).status).toBe(400)

    const huge = `np1$${'A'.repeat(9 * 1024 * 1024)}`
    expect(
      (await handle(req('PUT', '/api/snapshot', { sealed: huge, fingerprint: 'fp' }))).status
    ).toBe(413)
  })
})

describe('reviews', () => {
  it('stores what the phone uploads and lists it with a cursor', async () => {
    const post = await handle(
      req('POST', '/api/reviews', { reviews: [review('R1'), review('R2')] })
    )
    expect(post.status).toBe(200)

    const res = await handle(req('GET', '/api/reviews?after=0'))
    const body = (await res.json()) as { reviews: Review[]; cursor: number; more: boolean }
    expect(body.reviews.map((r) => r.id)).toEqual(['R1', 'R2'])
    expect(body.more).toBe(false)
    expect(body.cursor).toBeGreaterThan(0)
  })

  it('is idempotent: sending the same review again changes nothing (safe retries)', async () => {
    await handle(req('POST', '/api/reviews', { reviews: [review('R1')] }))
    await handle(req('POST', '/api/reviews', { reviews: [review('R1'), review('R2')] }))

    const body = (await (await handle(req('GET', '/api/reviews'))).json()) as { reviews: Review[] }
    expect(body.reviews.map((r) => r.id)).toEqual(['R1', 'R2'])
  })

  it('never overwrites a stored review: reviews are immutable', async () => {
    await handle(req('POST', '/api/reviews', { reviews: [review('R1', { rating: 1 })] }))
    await handle(req('POST', '/api/reviews', { reviews: [review('R1', { rating: 4 })] }))

    const body = (await (await handle(req('GET', '/api/reviews'))).json()) as { reviews: Review[] }
    expect(body.reviews).toHaveLength(1)
    expect(body.reviews[0]?.rating).toBe(1)
  })

  it('"after" returns only what came later, and an unchanged cursor when nothing is new', async () => {
    await handle(req('POST', '/api/reviews', { reviews: [review('R1')] }))
    const first = (await (await handle(req('GET', '/api/reviews'))).json()) as { cursor: number }
    await handle(req('POST', '/api/reviews', { reviews: [review('R2')] }))

    const later = (await (
      await handle(req('GET', `/api/reviews?after=${first.cursor}`))
    ).json()) as {
      reviews: Review[]
      cursor: number
    }
    expect(later.reviews.map((r) => r.id)).toEqual(['R2'])
    expect(later.cursor).toBeGreaterThan(first.cursor)

    const none = (await (
      await handle(req('GET', `/api/reviews?after=${later.cursor}`))
    ).json()) as {
      reviews: Review[]
      cursor: number
    }
    expect(none.reviews).toEqual([])
    expect(none.cursor).toBe(later.cursor)
  })

  it('pages: `limit` caps a page and `more` says there is a next one', async () => {
    await handle(
      req('POST', '/api/reviews', { reviews: [review('R1'), review('R2'), review('R3')] })
    )

    const page1 = (await (await handle(req('GET', '/api/reviews?limit=2'))).json()) as {
      reviews: Review[]
      cursor: number
      more: boolean
    }
    expect(page1.reviews.map((r) => r.id)).toEqual(['R1', 'R2'])
    expect(page1.more).toBe(true)

    const page2 = (await (
      await handle(req('GET', `/api/reviews?limit=2&after=${page1.cursor}`))
    ).json()) as {
      reviews: Review[]
      more: boolean
    }
    expect(page2.reviews.map((r) => r.id)).toEqual(['R3'])
    expect(page2.more).toBe(false)
  })

  it('rejects the whole batch if one review is malformed (nothing half-saved)', async () => {
    const res = await handle(
      req('POST', '/api/reviews', { reviews: [review('R1'), { id: 'R2', rating: 9 }] })
    )

    expect(res.status).toBe(400)
    const body = (await (await handle(req('GET', '/api/reviews'))).json()) as { reviews: Review[] }
    expect(body.reviews).toEqual([])
  })

  it('rejects bad bodies, bad query values and oversized batches', async () => {
    expect((await handle(req('POST', '/api/reviews', { reviews: 'x' }))).status).toBe(400)
    expect((await handle(req('POST', '/api/reviews', {}))).status).toBe(400)
    expect((await handle(req('GET', '/api/reviews?after=-1'))).status).toBe(400)
    expect((await handle(req('GET', '/api/reviews?after=abc'))).status).toBe(400)
    expect((await handle(req('GET', '/api/reviews?limit=0'))).status).toBe(400)

    const many = Array.from({ length: MAX_REVIEWS_PER_POST + 1 }, (_, i) => review(`R${i}`))
    expect((await handle(req('POST', '/api/reviews', { reviews: many }))).status).toBe(413)
  })

  it('an empty batch is accepted and does nothing', async () => {
    expect((await handle(req('POST', '/api/reviews', { reviews: [] }))).status).toBe(200)
  })
})

describe('errors', () => {
  it('a failing store becomes a 500 with no internal details', async () => {
    const broken = createHandler({
      store: {
        getSnapshot: () => Promise.reject(new Error('D1 exploded at row 7')),
        putSnapshot: () => Promise.reject(new Error('boom')),
        addReviews: () => Promise.reject(new Error('boom')),
        reviewsAfter: () => Promise.reject(new Error('boom'))
      },
      token: TOKEN,
      now: () => new Date()
    })

    const res = await broken(req('GET', '/api/snapshot'))

    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('row 7')
  })
})
