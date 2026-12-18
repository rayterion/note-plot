// O que o servidor guarda. A implementação (memória nos testes, D1 na Cloudflare) fica atrás desta
// interface: o handler não sabe onde os dados moram.

import type { Review } from '../src/core/model'

export interface StoredSnapshot {
  /** Texto cifrado (ver src/shared/seal.ts): o servidor nunca vê as notas. */
  sealed: string
  fingerprint: string
  updatedAt: string
}

export interface ReviewPage {
  reviews: Review[]
  /** Posição da última revisão devolvida; igual a `after` quando não há nada novo. */
  cursor: number
  more: boolean
}

export interface SyncStore {
  getSnapshot(): Promise<StoredSnapshot | null>
  putSnapshot(snapshot: StoredSnapshot): Promise<void>
  /** Guarda as que ainda não existem (por id); nunca altera uma já guardada. */
  addReviews(reviews: Review[]): Promise<void>
  reviewsAfter(after: number, limit: number): Promise<ReviewPage>
}
