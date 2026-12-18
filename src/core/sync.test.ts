import { beforeEach, describe, expect, it } from 'vitest'
import type { NoteView } from './board'
import { contentHash } from './hash'
import type { Review } from './model'
import { buildSnapshot, parseSnapshot } from './phoneSnapshot'
import { DEFAULT_STUDY_SETTINGS } from './study'
import {
  SyncError,
  downloadDeck,
  pullAllReviews,
  pushReviewsInBatches,
  syncReviews,
  uploadDeck
} from './sync'
import { MemoryRemote } from './testing/memory'

const PASS = 'frase de teste'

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

function snapshot(text = 'Pergunta?\n---\nResposta') {
  const note: NoteView = {
    id: 'N1',
    fileName: 'N1.txt',
    title: 'Card',
    text,
    hash: contentHash(text),
    words: 2,
    checks: null,
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study'
  }
  return buildSnapshot({
    notes: [note],
    blocks: [],
    cards: [],
    settings: DEFAULT_STUDY_SETTINGS,
    now: new Date('2026-11-10T12:00:00.000Z')
  })
}

let remote: MemoryRemote
beforeEach(() => {
  remote = new MemoryRemote()
})

describe('uploadDeck / downloadDeck', () => {
  it('the phone gets exactly the deck the computer sent', async () => {
    const snap = snapshot()
    await uploadDeck(remote, snap, PASS, null)

    const got = await downloadDeck(remote, PASS, null)

    expect(got).toMatchObject({ snapshot: snap })
  })

  it('what is stored on the server is sealed: no note text in clear', async () => {
    await uploadDeck(remote, snapshot('Segredo industrial\n---\nx'), PASS, null)

    expect(remote.deck?.sealed).not.toContain('Segredo')
    expect(remote.deck?.sealed.startsWith('np1$')).toBe(true)
  })

  it('does not upload again when nothing changed since the last upload', async () => {
    const first = await uploadDeck(remote, snapshot(), PASS, null)
    remote.calls.length = 0

    const again = await uploadDeck(remote, snapshot(), PASS, first.fingerprint)

    expect(again).toEqual({ uploaded: false, fingerprint: first.fingerprint })
    expect(remote.calls).toEqual([])
  })

  it('uploads again when a card changed', async () => {
    const first = await uploadDeck(remote, snapshot(), PASS, null)

    const next = await uploadDeck(remote, snapshot('Outra?\n---\nSim'), PASS, first.fingerprint)

    expect(next.uploaded).toBe(true)
    expect(next.fingerprint).not.toBe(first.fingerprint)
  })

  it('downloading with the current fingerprint says unchanged and costs no decryption', async () => {
    const up = await uploadDeck(remote, snapshot(), PASS, null)

    expect(await downloadDeck(remote, PASS, up.fingerprint)).toBe('unchanged')
  })

  it('returns null while the computer has not sent anything', async () => {
    expect(await downloadDeck(remote, PASS, null)).toBeNull()
  })

  it('a wrong passphrase is a SyncError of kind "passphrase", not a crash', async () => {
    await uploadDeck(remote, snapshot(), PASS, null)

    await expect(downloadDeck(remote, 'errada', null)).rejects.toMatchObject({
      name: 'SyncError',
      kind: 'passphrase'
    })
  })

  it('a deck that decrypts but is not a deck is a SyncError of kind "bad-response"', async () => {
    const { seal } = await import('./seal')
    remote.deck = { sealed: await seal('{"nada":1}', PASS), fingerprint: 'x', updatedAt: 't' }

    await expect(downloadDeck(remote, PASS, null)).rejects.toMatchObject({ kind: 'bad-response' })
  })

  it('the stored deck parses back with the public parser', async () => {
    const up = await uploadDeck(remote, snapshot(), PASS, null)
    const { open } = await import('./seal')

    expect(up.uploaded).toBe(true)
    expect(parseSnapshot(await open(remote.deck?.sealed ?? '', PASS))).toEqual(snapshot())
  })
})

describe('pullAllReviews', () => {
  it('follows every page until the end and returns the final cursor', async () => {
    remote.reviews = Array.from({ length: 7 }, (_, i) => review(`R${i}`))

    const out = await pullAllReviews(remote, 0, 3)

    expect(out.reviews.map((r) => r.id)).toEqual(['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6'])
    expect(out.cursor).toBe(7)
  })

  it('starts from the given cursor and keeps it when there is nothing new', async () => {
    remote.reviews = [review('R0'), review('R1')]

    const out = await pullAllReviews(remote, 2)

    expect(out).toEqual({ reviews: [], cursor: 2 })
  })
})

describe('pushReviewsInBatches', () => {
  it('splits a long list into batches the server accepts', async () => {
    const many = Array.from({ length: 1201 }, (_, i) => review(`R${i}`))

    await pushReviewsInBatches(remote, many, 500)

    expect(remote.calls).toEqual(['pushReviews:500', 'pushReviews:500', 'pushReviews:201'])
    expect(remote.reviews).toHaveLength(1201)
  })

  it('sends nothing for an empty list', async () => {
    await pushReviewsInBatches(remote, [])

    expect(remote.calls).toEqual([])
  })
})

describe('syncReviews', () => {
  it('pushes what is pending, then returns what others made (and the echo of its own)', async () => {
    remote.reviews = [review('PC1', { installId: 'pc' })]

    const out = await syncReviews(remote, {
      cursor: 0,
      pending: [review('PH1', { installId: 'phone' })]
    })

    expect(remote.reviews.map((r) => r.id)).toEqual(['PC1', 'PH1'])
    expect(out.incoming.map((r) => r.id).sort()).toEqual(['PC1', 'PH1'])
    expect(out.cursor).toBe(2)
  })

  it('a failed push does not move the cursor and loses nothing: the caller retries the same pending list', async () => {
    remote.failNext = new SyncError('network', 'sem rede')

    await expect(syncReviews(remote, { cursor: 5, pending: [review('X')] })).rejects.toMatchObject({
      kind: 'network'
    })

    const out = await syncReviews(remote, { cursor: 0, pending: [review('X')] })
    expect(out.incoming.map((r) => r.id)).toEqual(['X'])
  })

  it('is idempotent: the same pending list twice stores each review once', async () => {
    await syncReviews(remote, { cursor: 0, pending: [review('X')] })
    await syncReviews(remote, { cursor: 0, pending: [review('X')] })

    expect(remote.reviews).toHaveLength(1)
  })

  it('two devices converge on the same set of reviews, in any order of syncing', async () => {
    const pc = [review('A', { installId: 'pc' }), review('B', { installId: 'pc' })]
    const phone = [review('C', { installId: 'phone' })]

    const phoneFirst = await syncReviews(remote, { cursor: 0, pending: phone })
    const pcSide = await syncReviews(remote, { cursor: 0, pending: pc })
    const phoneAgain = await syncReviews(remote, { cursor: phoneFirst.cursor, pending: [] })

    const ids = (rs: Review[]) => rs.map((r) => r.id).sort()
    expect(ids(pcSide.incoming)).toEqual(['A', 'B', 'C'])
    expect(ids([...phoneFirst.incoming, ...phoneAgain.incoming])).toEqual(['A', 'B', 'C'])
  })
})

describe('SyncError', () => {
  it('carries its kind and is an Error', () => {
    const e = new SyncError('auth', 'token errado')

    expect(e).toBeInstanceOf(Error)
    expect(e.kind).toBe('auth')
    expect(e.name).toBe('SyncError')
  })
})
