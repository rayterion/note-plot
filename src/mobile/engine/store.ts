// O que o celular guarda no aparelho. O motor só conhece esta interface; a implementação real é o
// IndexedDB do Safari (idbStore.ts) e os testes usam a de memória.

import type { PhoneSyncConfig, Review } from '../../core/model'
import type { PhoneSnapshot } from '../../core/phoneSnapshot'

export type MobileConfig = PhoneSyncConfig

export interface StoredDeck {
  snapshot: PhoneSnapshot
  /** A impressão que o servidor deu a este baralho (para não baixar de novo o que já se tem). */
  fingerprint: string
}

export interface MobileMeta {
  /** Até onde se leu o servidor de revisões. */
  cursor: number
  /** Identifica este aparelho nas revisões; criado na primeira abertura. */
  installId: string | null
  lastSyncAt: string | null
}

export interface MobileStore {
  getConfig(): Promise<MobileConfig | null>
  setConfig(config: MobileConfig | null): Promise<void>
  getDeck(): Promise<StoredDeck | null>
  setDeck(deck: StoredDeck): Promise<void>
  /** Todas as revisões que o aparelho conhece: as próprias e as que vieram do servidor. */
  getReviews(): Promise<Review[]>
  /** Grava por id: repetir uma revisão não duplica. */
  putReviews(reviews: Review[]): Promise<void>
  deleteReview(id: string): Promise<void>
  /** Ids das revisões feitas aqui que o servidor ainda não confirmou. */
  getOutbox(): Promise<string[]>
  addOutbox(ids: string[]): Promise<void>
  removeOutbox(ids: string[]): Promise<void>
  getMeta(): Promise<MobileMeta>
  setMeta(patch: Partial<MobileMeta>): Promise<void>
  /** Esquece tudo (configuração, baralho, revisões, fila). */
  clear(): Promise<void>
}
