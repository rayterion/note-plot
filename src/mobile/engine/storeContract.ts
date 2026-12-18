// Bateria que toda implementação de MobileStore precisa passar (memória e IndexedDB).

import { describe, expect, it } from 'vitest'
import type { Review } from '../../core/model'
import type { PhoneSnapshot } from '../../core/phoneSnapshot'
import { DEFAULT_STUDY_SETTINGS } from '../../core/study'
import type { MobileStore } from './store'

const review = (id: string, over: Partial<Review> = {}): Review => ({
  id,
  noteId: 'N1',
  at: '2026-11-04T09:00:00.000Z',
  rating: 3,
  durationMs: 1000,
  contentHash: 'h',
  installId: 'iphone',
  ...over
})

function snapshot(text = 'Pergunta?\n---\nResposta'): PhoneSnapshot {
  return {
    version: 1,
    createdAt: '2026-11-10T12:00:00.000Z',
    blocks: [{ id: 'B1', name: 'Biologia' }],
    cards: [
      {
        id: 'N1',
        title: 'Card',
        text,
        hash: 'hh',
        blockIds: ['B1'],
        addedAt: '2026-11-03T08:00:00.000Z',
        suspended: false,
        buriedUntil: null
      }
    ],
    settings: DEFAULT_STUDY_SETTINGS
  }
}

export interface StoreFactory {
  /** Um aparelho limpo. */
  create: () => Promise<MobileStore>
  /** Abre de novo o mesmo aparelho (fechar e reabrir o app); ausente = não se aplica. */
  reopen?: (store: MobileStore) => Promise<MobileStore>
}

export function describeMobileStoreContract(name: string, factory: StoreFactory) {
  describe(`${name} (contrato do MobileStore)`, () => {
    it('starts empty, with default meta', async () => {
      const store = await factory.create()

      expect(await store.getConfig()).toBeNull()
      expect(await store.getDeck()).toBeNull()
      expect(await store.getReviews()).toEqual([])
      expect(await store.getOutbox()).toEqual([])
      expect(await store.getMeta()).toEqual({ cursor: 0, installId: null, lastSyncAt: null })
    })

    it('keeps the config, and null erases it', async () => {
      const store = await factory.create()
      const config = { serverUrl: 'https://x.test', token: 't', passphrase: 'frase com ç' }

      await store.setConfig(config)
      expect(await store.getConfig()).toEqual(config)

      await store.setConfig(null)
      expect(await store.getConfig()).toBeNull()
    })

    it('keeps the deck and replaces it with a newer one', async () => {
      const store = await factory.create()

      await store.setDeck({ snapshot: snapshot('A?\n---\nB'), fingerprint: 'f1' })
      await store.setDeck({ snapshot: snapshot('C?\n---\nD'), fingerprint: 'f2' })

      const deck = await store.getDeck()
      expect(deck?.fingerprint).toBe('f2')
      expect(deck?.snapshot.cards[0]?.text).toBe('C?\n---\nD')
    })

    it('stores a big deck (a few MB of notes)', async () => {
      const store = await factory.create()
      const big = snapshot(`${'linha de nota com acento ção\n'.repeat(80_000)}---\nfim`)

      await store.setDeck({ snapshot: big, fingerprint: 'big' })

      expect((await store.getDeck())?.snapshot.cards[0]?.text.length).toBe(
        big.cards[0]?.text.length
      )
    })

    it('stores reviews by id: saving again never duplicates, the first copy stays', async () => {
      const store = await factory.create()

      await store.putReviews([review('R1', { rating: 1 }), review('R2')])
      await store.putReviews([review('R1', { rating: 4 }), review('R3')])

      const all = await store.getReviews()
      expect(all.map((r) => r.id).sort()).toEqual(['R1', 'R2', 'R3'])
      expect(all.find((r) => r.id === 'R1')?.rating).toBe(1)
    })

    it('deletes one review and ignores a missing id', async () => {
      const store = await factory.create()
      await store.putReviews([review('R1'), review('R2')])

      await store.deleteReview('R1')
      await store.deleteReview('NAO-EXISTE')

      expect((await store.getReviews()).map((r) => r.id)).toEqual(['R2'])
    })

    it('has an outbox with no repeats, and removes only what was confirmed', async () => {
      const store = await factory.create()

      await store.addOutbox(['R1', 'R2'])
      await store.addOutbox(['R2', 'R3'])
      expect((await store.getOutbox()).sort()).toEqual(['R1', 'R2', 'R3'])

      await store.removeOutbox(['R1', 'R3', 'NAO-EXISTE'])
      expect(await store.getOutbox()).toEqual(['R2'])
    })

    it('merges meta patches without losing the other fields', async () => {
      const store = await factory.create()

      await store.setMeta({ installId: 'iphone-1' })
      await store.setMeta({ cursor: 42 })
      await store.setMeta({ lastSyncAt: '2026-11-10T12:00:00.000Z' })

      expect(await store.getMeta()).toEqual({
        cursor: 42,
        installId: 'iphone-1',
        lastSyncAt: '2026-11-10T12:00:00.000Z'
      })
    })

    it('hands out copies: changing what was read never changes what is stored', async () => {
      const store = await factory.create()
      await store.putReviews([review('R1')])
      await store.setDeck({ snapshot: snapshot(), fingerprint: 'f' })

      ;(await store.getReviews())[0]!.rating = 1
      ;(await store.getDeck())!.snapshot.cards.length = 0

      expect((await store.getReviews())[0]?.rating).toBe(3)
      expect((await store.getDeck())?.snapshot.cards).toHaveLength(1)
    })

    it('clear forgets everything', async () => {
      const store = await factory.create()
      await store.setConfig({ serverUrl: 'https://x.test', token: 't', passphrase: 'p' })
      await store.setDeck({ snapshot: snapshot(), fingerprint: 'f' })
      await store.putReviews([review('R1')])
      await store.addOutbox(['R1'])
      await store.setMeta({ cursor: 9, installId: 'i', lastSyncAt: 'x' })

      await store.clear()

      expect(await store.getConfig()).toBeNull()
      expect(await store.getDeck()).toBeNull()
      expect(await store.getReviews()).toEqual([])
      expect(await store.getOutbox()).toEqual([])
      expect(await store.getMeta()).toEqual({ cursor: 0, installId: null, lastSyncAt: null })
    })

    if (factory.reopen) {
      it('survives closing and reopening the app', async () => {
        const first = await factory.create()
        await first.setConfig({ serverUrl: 'https://x.test', token: 't', passphrase: 'p' })
        await first.setDeck({ snapshot: snapshot(), fingerprint: 'f' })
        await first.putReviews([review('R1')])
        await first.addOutbox(['R1'])
        await first.setMeta({ cursor: 7, installId: 'iphone-1' })

        const second = await factory.reopen!(first)

        expect(await second.getConfig()).toMatchObject({ token: 't' })
        expect((await second.getDeck())?.fingerprint).toBe('f')
        expect((await second.getReviews()).map((r) => r.id)).toEqual(['R1'])
        expect(await second.getOutbox()).toEqual(['R1'])
        expect(await second.getMeta()).toMatchObject({ cursor: 7, installId: 'iphone-1' })
      })
    }
  })
}
