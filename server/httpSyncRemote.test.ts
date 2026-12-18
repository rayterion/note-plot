import { beforeEach, describe, expect, it } from 'vitest'
import type { Review } from '../src/core/model'
import { SyncError } from '../src/core/sync'
import { HttpSyncRemote, type FetchLike } from '../src/shared/httpSyncRemote'
import { createHandler } from './handler'
import { MemorySyncStore } from './memoryStore'

const TOKEN = 'token-de-teste'
const BASE = 'https://sync.example.test'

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

let store: MemorySyncStore
let requests: { url: string; method: string; auth: string | null }[]
let viaServer: FetchLike

beforeEach(() => {
  store = new MemorySyncStore()
  requests = []
  const handle = createHandler({
    store,
    token: TOKEN,
    now: () => new Date('2026-11-10T12:00:00.000Z')
  })
  viaServer = async (url, init) => {
    const request = new Request(url, init)
    requests.push({
      url: request.url,
      method: request.method,
      auth: request.headers.get('authorization')
    })
    return handle(request)
  }
})

const client = (
  over: { token?: string; base?: string; fetch?: FetchLike; timeoutMs?: number } = {}
) =>
  new HttpSyncRemote({
    baseUrl: over.base ?? BASE,
    token: over.token ?? TOKEN,
    fetch: over.fetch ?? viaServer,
    timeoutMs: over.timeoutMs
  })

describe('HttpSyncRemote against the real handler', () => {
  it('ping works with the right token and fails as "auth" with a wrong one', async () => {
    await expect(client().ping()).resolves.toBeUndefined()
    await expect(client({ token: 'errado' }).ping()).rejects.toMatchObject({
      name: 'SyncError',
      kind: 'auth'
    })
  })

  it('sends the token as a Bearer header and talks only to the configured address', async () => {
    await client().ping()

    expect(requests).toEqual([{ url: `${BASE}/api/ping`, method: 'GET', auth: `Bearer ${TOKEN}` }])
  })

  it('accepts a base URL with trailing slashes or spaces', async () => {
    await client({ base: `  ${BASE}//  ` }).ping()

    expect(requests[0]?.url).toBe(`${BASE}/api/ping`)
  })

  it('round-trips the deck: nothing yet = null, then the sealed text, then "unchanged"', async () => {
    const remote = client()
    expect(await remote.getDeck()).toBeNull()

    await remote.putDeck('np1$abc', 'fp1')

    expect(await remote.getDeck()).toEqual({
      sealed: 'np1$abc',
      fingerprint: 'fp1',
      updatedAt: '2026-11-10T12:00:00.000Z'
    })
    expect(await remote.getDeck('fp1')).toBe('unchanged')
    expect(await remote.getDeck('outro')).toMatchObject({ fingerprint: 'fp1' })
  })

  it('refuses to upload text that is not sealed (the server says 400)', async () => {
    await expect(client().putDeck('{"cards":[]}', 'fp')).rejects.toMatchObject({ kind: 'server' })
  })

  it('pushes and pulls reviews with a cursor and pages', async () => {
    const remote = client()
    await remote.pushReviews([review('R1'), review('R2'), review('R3')])
    await remote.pushReviews([review('R2'), review('R4')])

    const page1 = await remote.pullReviews(0, 3)
    const page2 = await remote.pullReviews(page1.cursor, 3)

    expect(page1.reviews.map((r) => r.id)).toEqual(['R1', 'R2', 'R3'])
    expect(page1.more).toBe(true)
    expect(page2.reviews.map((r) => r.id)).toEqual(['R4'])
    expect(page2.more).toBe(false)
  })

  it('an empty push does not hit the network', async () => {
    await client().pushReviews([])

    expect(requests).toEqual([])
  })
})

describe('HttpSyncRemote failure handling', () => {
  it('a network failure is a "network" SyncError, with no token in the message', async () => {
    const down: FetchLike = () => Promise.reject(new TypeError('Failed to fetch'))

    const error = await client({ fetch: down })
      .ping()
      .catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SyncError)
    expect((error as SyncError).kind).toBe('network')
    expect((error as SyncError).message).not.toContain(TOKEN)
  })

  it('a request that never answers times out as "network"', async () => {
    const hang: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError'))
        )
      })

    await expect(client({ fetch: hang, timeoutMs: 20 }).ping()).rejects.toMatchObject({
      kind: 'network'
    })
  })

  it('a 5xx is a "server" error', async () => {
    const broken: FetchLike = async () => new Response('boom', { status: 502 })

    await expect(client({ fetch: broken }).getDeck()).rejects.toMatchObject({ kind: 'server' })
  })

  it('an HTML page instead of JSON (a captive portal, a wrong URL) is "bad-response"', async () => {
    const html: FetchLike = async () =>
      new Response('<html>entre no wifi</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' }
      })

    await expect(client({ fetch: html }).getDeck()).rejects.toMatchObject({ kind: 'bad-response' })
    await expect(client({ fetch: html }).pullReviews(0)).rejects.toMatchObject({
      kind: 'bad-response'
    })
  })

  it('a review page with an invalid review is "bad-response", never half-applied', async () => {
    const bad: FetchLike = async () =>
      new Response(JSON.stringify({ reviews: [{ id: 'x' }], cursor: 1, more: false }), {
        status: 200
      })

    await expect(client({ fetch: bad }).pullReviews(0)).rejects.toMatchObject({
      kind: 'bad-response'
    })
  })

  it('a deck response without the expected fields is "bad-response"', async () => {
    const bad: FetchLike = async () => new Response(JSON.stringify({ sealed: 5 }), { status: 200 })

    await expect(client({ fetch: bad }).getDeck()).rejects.toMatchObject({ kind: 'bad-response' })
  })

  it('rejects an address that is not http(s) before sending anything', () => {
    for (const base of ['', 'sync.example.com', 'ftp://x.test', 'javascript:alert(1)']) {
      expect(() => client({ base })).toThrow(SyncError)
    }
    expect(requests).toEqual([])
  })

  it('allows plain http only for local development', () => {
    expect(() => client({ base: 'http://localhost:8787' })).not.toThrow()
    expect(() => client({ base: 'http://127.0.0.1:8787' })).not.toThrow()
    expect(() => client({ base: 'http://sync.example.test' })).toThrow(SyncError)
  })
})
