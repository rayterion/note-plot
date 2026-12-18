import type { Review } from '../../core/model'
import type { MobileConfig, MobileMeta, MobileStore, StoredDeck } from './store'

const EMPTY_META: MobileMeta = { cursor: 0, installId: null, lastSyncAt: null }

/** Guarda tudo na memória: testes e desenvolvimento sem aparelho. Devolve sempre cópias. */
export class MemoryMobileStore implements MobileStore {
  private config: MobileConfig | null = null
  private deck: StoredDeck | null = null
  private reviews = new Map<string, Review>()
  private outbox = new Set<string>()
  private meta: MobileMeta = { ...EMPTY_META }

  async getConfig(): Promise<MobileConfig | null> {
    return this.config ? { ...this.config } : null
  }

  async setConfig(config: MobileConfig | null): Promise<void> {
    this.config = config ? { ...config } : null
  }

  async getDeck(): Promise<StoredDeck | null> {
    return this.deck ? structuredClone(this.deck) : null
  }

  async setDeck(deck: StoredDeck): Promise<void> {
    this.deck = structuredClone(deck)
  }

  async getReviews(): Promise<Review[]> {
    return [...this.reviews.values()].map((r) => ({ ...r }))
  }

  async putReviews(reviews: Review[]): Promise<void> {
    for (const r of reviews) if (!this.reviews.has(r.id)) this.reviews.set(r.id, { ...r })
  }

  async deleteReview(id: string): Promise<void> {
    this.reviews.delete(id)
  }

  async getOutbox(): Promise<string[]> {
    return [...this.outbox]
  }

  async addOutbox(ids: string[]): Promise<void> {
    for (const id of ids) this.outbox.add(id)
  }

  async removeOutbox(ids: string[]): Promise<void> {
    for (const id of ids) this.outbox.delete(id)
  }

  async getMeta(): Promise<MobileMeta> {
    return { ...this.meta }
  }

  async setMeta(patch: Partial<MobileMeta>): Promise<void> {
    this.meta = { ...this.meta, ...patch }
  }

  async clear(): Promise<void> {
    this.config = null
    this.deck = null
    this.reviews.clear()
    this.outbox.clear()
    this.meta = { ...EMPTY_META }
  }
}
