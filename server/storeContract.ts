// Bateria de testes que toda implementação de SyncStore precisa passar (memória, D1).

import { describe, expect, it } from 'vitest'
import type { Review } from '../src/core/model'
import type { SyncStore } from './store'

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

export function describeStoreContract(name: string, create: () => Promise<SyncStore> | SyncStore) {
  describe(`${name} (contrato do SyncStore)`, () => {
    it('has no snapshot at first', async () => {
      expect(await (await create()).getSnapshot()).toBeNull()
    })

    it('stores and returns a snapshot, replacing the previous one', async () => {
      const store = await create()
      await store.putSnapshot({
        sealed: 'np1$a',
        fingerprint: 'f1',
        updatedAt: '2026-11-10T00:00:00.000Z'
      })
      await store.putSnapshot({
        sealed: 'np1$b',
        fingerprint: 'f2',
        updatedAt: '2026-11-11T00:00:00.000Z'
      })

      expect(await store.getSnapshot()).toEqual({
        sealed: 'np1$b',
        fingerprint: 'f2',
        updatedAt: '2026-11-11T00:00:00.000Z'
      })
    })

    it('round-trips a snapshot much bigger than one database row (chunking)', async () => {
      const store = await create()
      const sealed = `np1$${'Ab-_9'.repeat(900_000)}` // ~4,5 MB

      await store.putSnapshot({ sealed, fingerprint: 'big', updatedAt: '2026-11-10T00:00:00.000Z' })

      const back = await store.getSnapshot()
      expect(back?.sealed.length).toBe(sealed.length)
      expect(back?.sealed === sealed).toBe(true)
    })

    it('a smaller snapshot after a bigger one leaves no leftovers', async () => {
      const store = await create()
      await store.putSnapshot({
        sealed: `np1$${'x'.repeat(2_500_000)}`,
        fingerprint: 'big',
        updatedAt: 't'
      })
      await store.putSnapshot({ sealed: 'np1$small', fingerprint: 'small', updatedAt: 't' })

      expect((await store.getSnapshot())?.sealed).toBe('np1$small')
    })

    it('adds reviews in arrival order and pages through them', async () => {
      const store = await create()
      await store.addReviews([review('R1'), review('R2'), review('R3')])

      const first = await store.reviewsAfter(0, 2)
      expect(first.reviews.map((r) => r.id)).toEqual(['R1', 'R2'])
      expect(first.more).toBe(true)

      const second = await store.reviewsAfter(first.cursor, 2)
      expect(second.reviews.map((r) => r.id)).toEqual(['R3'])
      expect(second.more).toBe(false)

      const none = await store.reviewsAfter(second.cursor, 2)
      expect(none).toEqual({ reviews: [], cursor: second.cursor, more: false })
    })

    it('ignores a review whose id already exists and keeps the stored one', async () => {
      const store = await create()
      await store.addReviews([review('R1', { rating: 1 })])
      await store.addReviews([review('R1', { rating: 4 }), review('R2')])

      const { reviews } = await store.reviewsAfter(0, 10)
      expect(reviews.map((r) => [r.id, r.rating])).toEqual([
        ['R1', 1],
        ['R2', 3]
      ])
    })

    it('a review that arrives later always gets a later cursor', async () => {
      const store = await create()
      await store.addReviews([review('R1')])
      const cursor = (await store.reviewsAfter(0, 10)).cursor
      await store.addReviews([review('R2', { at: '2020-01-01T00:00:00.000Z' })])

      expect((await store.reviewsAfter(cursor, 10)).reviews.map((r) => r.id)).toEqual(['R2'])
    })

    it('takes a big batch in one call (more rows than one SQL statement can bind)', async () => {
      const store = await create()
      const many = Array.from({ length: 500 }, (_, i) => review(`R${String(i).padStart(4, '0')}`))

      await store.addReviews(many)

      const all = await store.reviewsAfter(0, 1000)
      expect(all.reviews).toHaveLength(500)
      expect(all.reviews[499]?.id).toBe('R0499')
    })

    it('round-trips every review field, including accents', async () => {
      const store = await create()
      const full = review('R1', { noteId: 'NÓTA', contentHash: 'ção', installId: 'iPhone' })
      await store.addReviews([full])

      expect((await store.reviewsAfter(0, 10)).reviews).toEqual([full])
    })
  })
}
