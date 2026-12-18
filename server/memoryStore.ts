import type { Review } from '../src/core/model'
import type { ReviewPage, StoredSnapshot, SyncStore } from './store'

/** Guarda tudo na memória: usado nos testes e como referência do comportamento esperado. */
export class MemorySyncStore implements SyncStore {
  snapshot: StoredSnapshot | null = null
  /** Na ordem de chegada; a posição + 1 é o cursor. */
  readonly reviews: Review[] = []
  private readonly ids = new Set<string>()

  async getSnapshot(): Promise<StoredSnapshot | null> {
    return this.snapshot ? { ...this.snapshot } : null
  }

  async putSnapshot(snapshot: StoredSnapshot): Promise<void> {
    this.snapshot = { ...snapshot }
  }

  async addReviews(reviews: Review[]): Promise<void> {
    for (const review of reviews) {
      if (this.ids.has(review.id)) continue
      this.ids.add(review.id)
      this.reviews.push({ ...review })
    }
  }

  async reviewsAfter(after: number, limit: number): Promise<ReviewPage> {
    const slice = this.reviews.slice(after, after + limit + 1)
    const page = slice.slice(0, limit)
    return {
      reviews: page.map((r) => ({ ...r })),
      cursor: after + page.length,
      more: slice.length > limit
    }
  }
}
