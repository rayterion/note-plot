// MobileStore no IndexedDB do Safari: é o que sobrevive a fechar o app no iPhone.
//
// Três lugares: `kv` (configuração, baralho e meta, um valor cada), `reviews` (uma por id) e
// `outbox` (ids a enviar). O baralho vai inteiro num valor só: são alguns MB de texto no máximo.

import type { Review } from '../../core/model'
import type { MobileConfig, MobileMeta, MobileStore, StoredDeck } from './store'

const KV = 'kv'
const REVIEWS = 'reviews'
const OUTBOX = 'outbox'
const ALL = [KV, REVIEWS, OUTBOX]

const EMPTY_META: MobileMeta = { cursor: 0, installId: null, lastSyncAt: null }

const request = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Transação cancelada'))
  })

export class IdbMobileStore implements MobileStore {
  private readonly db: Promise<IDBDatabase>

  constructor(name = 'note-plot-celular') {
    this.db = new Promise((resolve, reject) => {
      const open = indexedDB.open(name, 1)
      open.onupgradeneeded = () => {
        const db = open.result
        db.createObjectStore(KV)
        db.createObjectStore(REVIEWS, { keyPath: 'id' })
        db.createObjectStore(OUTBOX)
      }
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
  }

  /**
   * Uma transação por operação. Dentro de `work` só se espera pedidos do IndexedDB: esperar qualquer
   * outra coisa faz a transação fechar sozinha antes da hora.
   */
  private async run<T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => Promise<T>
  ): Promise<T> {
    const tx = (await this.db).transaction(stores, mode)
    const finished = done(tx)
    const result = await work(tx)
    await finished
    return result
  }

  private getKv<T>(key: string): Promise<T | undefined> {
    return this.run([KV], 'readonly', (tx) => request<T | undefined>(tx.objectStore(KV).get(key)))
  }

  private async setKv(key: string, value: unknown): Promise<void> {
    await this.run([KV], 'readwrite', (tx) => request(tx.objectStore(KV).put(value, key)))
  }

  async getConfig(): Promise<MobileConfig | null> {
    return (await this.getKv<MobileConfig>('config')) ?? null
  }

  async setConfig(config: MobileConfig | null): Promise<void> {
    if (config) return this.setKv('config', config)
    await this.run([KV], 'readwrite', (tx) => request(tx.objectStore(KV).delete('config')))
  }

  async getDeck(): Promise<StoredDeck | null> {
    return (await this.getKv<StoredDeck>('deck')) ?? null
  }

  setDeck(deck: StoredDeck): Promise<void> {
    return this.setKv('deck', deck)
  }

  getReviews(): Promise<Review[]> {
    return this.run([REVIEWS], 'readonly', (tx) =>
      request<Review[]>(tx.objectStore(REVIEWS).getAll())
    )
  }

  async putReviews(reviews: Review[]): Promise<void> {
    await this.run([REVIEWS], 'readwrite', async (tx) => {
      const store = tx.objectStore(REVIEWS)
      for (const review of reviews) {
        // A primeira cópia fica: revisões nunca são editadas.
        if ((await request(store.getKey(review.id))) === undefined) await request(store.add(review))
      }
    })
  }

  async deleteReview(id: string): Promise<void> {
    await this.run([REVIEWS], 'readwrite', (tx) => request(tx.objectStore(REVIEWS).delete(id)))
  }

  getOutbox(): Promise<string[]> {
    return this.run([OUTBOX], 'readonly', async (tx) =>
      (await request(tx.objectStore(OUTBOX).getAllKeys())).map(String)
    )
  }

  async addOutbox(ids: string[]): Promise<void> {
    await this.run([OUTBOX], 'readwrite', async (tx) => {
      for (const id of ids) await request(tx.objectStore(OUTBOX).put(id, id))
    })
  }

  async removeOutbox(ids: string[]): Promise<void> {
    await this.run([OUTBOX], 'readwrite', async (tx) => {
      for (const id of ids) await request(tx.objectStore(OUTBOX).delete(id))
    })
  }

  async getMeta(): Promise<MobileMeta> {
    return { ...EMPTY_META, ...((await this.getKv<Partial<MobileMeta>>('meta')) ?? {}) }
  }

  async setMeta(patch: Partial<MobileMeta>): Promise<void> {
    await this.setKv('meta', { ...(await this.getMeta()), ...patch })
  }

  async clear(): Promise<void> {
    await this.run(ALL, 'readwrite', async (tx) => {
      for (const name of ALL) await request(tx.objectStore(name).clear())
    })
  }
}
