// O que acabou de chegar ao canvas: a nota nova floresce e o fio novo se desenha, uma vez. Não dá para
// animar ao montar: o React Flow desmonta o que sai da tela e monta de novo quando volta.

import type { Id } from '../../../core/model'
import { createKeyedStore, type KeyedStore } from './flow'

/** Um pouco mais que a animação mais longa (np-draw, 350 ms, em styles/motion.css). */
export const ARRIVAL_MS = 400

/** Mais que isto de uma vez é pasta sincronizando ou importação, não alguém criando. */
export const MAX_ARRIVALS = 12

type Item = { id: Id }

/** Ids que estão em `next` e não estavam em `previous`; vazio quando é um quadro inteiro chegando. */
export function arrivals(previous: readonly Item[], next: readonly Item[]): Id[] {
  const known = new Set(previous.map((i) => i.id))
  const fresh = next.filter((i) => !known.has(i.id)).map((i) => i.id)
  const loading = previous.length === 0 && fresh.length > 1
  return loading || fresh.length > MAX_ARRIVALS ? [] : fresh
}

export interface Arrivals extends Pick<KeyedStore<true>, 'get' | 'subscribe'> {
  update(items: readonly Item[]): void
}

export function createArrivals(initial: readonly Item[]): Arrivals {
  const store = createKeyedStore<true>()
  let known = initial
  let current: ReadonlyMap<Id, true> = new Map()
  const show = (next: Map<Id, true>) => {
    current = next
    store.set(next)
  }
  return {
    get: store.get,
    subscribe: store.subscribe,
    update(items) {
      if (items === known) return
      const fresh = arrivals(known, items)
      known = items
      if (fresh.length === 0) return
      show(new Map([...current, ...fresh.map((id) => [id, true] as const)]))
      setTimeout(() => {
        const rest = new Map(current)
        for (const id of fresh) rest.delete(id)
        show(rest)
      }, ARRIVAL_MS)
    }
  }
}
