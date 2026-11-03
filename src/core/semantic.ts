// Índice de significado: mantém um vetor por nota (recalcula só o que mudou) e busca por similaridade.

import type { NoteView } from './board'
import { contentHash } from './hash'
import type { Id } from './model'
import type { Embedder, EmbeddingStore, StoredEmbedding } from './ports'
import { dot } from './vector'

export type SemanticStatus =
  | { state: 'idle' }
  | { state: 'loading-model'; progress: number }
  | { state: 'indexing'; done: number; total: number }
  | { state: 'ready'; count: number }
  | { state: 'unavailable'; reason: string }

export interface SemanticHit {
  id: Id
  score: number
}

export interface SemanticIndex {
  /** Atualiza os vetores para refletir estas notas. Nunca rejeita: falhas viram status. */
  sync(notes: NoteView[]): Promise<void>
  search(text: string): Promise<SemanticHit[]>
}

export interface SemanticOptions {
  embedder: Embedder
  store: EmbeddingStore
  onStatus: (status: SemanticStatus) => void
  /** Similaridade mínima absoluta. */
  minScore: number
  /** Só entra quem estiver a no máximo `margin` do melhor resultado. */
  margin: number
  limit: number
  batchSize?: number
  /** O modelo só olha o começo do texto; cortar aqui evita trabalho à toa. */
  maxChars?: number
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function createSemanticIndex({
  embedder,
  store,
  onStatus,
  minScore,
  margin,
  limit,
  batchSize = 16,
  maxChars = 2000
}: SemanticOptions): SemanticIndex {
  let entries: Map<Id, StoredEmbedding> | null = null
  let prepared: Promise<void> | null = null
  let unavailable = false

  // Syncs em fila: um pedido feito durante outro roda depois, com as notas mais recentes.
  let chain: Promise<void> = Promise.resolve()
  let latest: NoteView[] = []
  let queued = false

  async function run(notes: NoteView[]): Promise<void> {
    if (unavailable) return
    try {
      if (!prepared) {
        onStatus({ state: 'loading-model', progress: 0 })
        prepared = embedder.prepare((progress) => onStatus({ state: 'loading-model', progress }))
      }
      await prepared
      entries ??= await store.load(embedder.modelId)
    } catch (error) {
      unavailable = true
      onStatus({ state: 'unavailable', reason: message(error) })
      return
    }

    const current = entries
    const alive = new Set(notes.map((n) => n.id))
    let changed = false
    for (const id of [...current.keys()]) {
      if (!alive.has(id)) {
        current.delete(id)
        changed = true
      }
    }
    const todo = notes
      // O título conta para o significado; a versão muda se o texto ou o título mudarem.
      .map((n) => ({
        id: n.id,
        text: [n.title, n.text].filter(Boolean).join('\n').slice(0, maxChars),
        hash: `${n.hash}:${contentHash(n.title)}`
      }))
      .filter((n) => current.get(n.id)?.hash !== n.hash)

    try {
      for (let i = 0; i < todo.length; i += batchSize) {
        const batch = todo.slice(i, i + batchSize)
        const vectors = await embedder.embedPassages(batch.map((n) => n.text))
        batch.forEach((n, k) => current.set(n.id, { hash: n.hash, vector: vectors[k]! }))
        changed = true
        const done = Math.min(i + batchSize, todo.length)
        if (done < todo.length) onStatus({ state: 'indexing', done, total: todo.length })
      }
    } catch (error) {
      onStatus({ state: 'unavailable', reason: message(error) })
      return
    } finally {
      if (changed) await store.save(embedder.modelId, current).catch(() => {})
    }
    onStatus({ state: 'ready', count: current.size })
  }

  return {
    sync(notes) {
      latest = notes
      if (!queued) {
        queued = true
        chain = chain.then(() => {
          queued = false
          return run(latest)
        })
      }
      return chain
    },

    async search(text) {
      if (unavailable || !entries || entries.size === 0) return []
      const query = await embedder.embedQuery(text)
      const scored = [...entries].map(([id, e]) => ({ id, score: dot(query, e.vector) }))
      scored.sort((a, b) => b.score - a.score)
      const best = scored[0]?.score ?? 0
      return scored.filter((h) => h.score >= minScore && h.score >= best - margin).slice(0, limit)
    }
  }
}
