import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARRIVAL_MS, MAX_ARRIVALS, arrivals, createArrivals } from './arrivals'

const items = (...ids: string[]) => ids.map((id) => ({ id }))
const many = (n: number, prefix = 'N') => items(...Array.from({ length: n }, (_, i) => prefix + i))

describe('arrivals: what just came to the canvas', () => {
  it('is the item that was not there before', () => {
    expect(arrivals(items('A', 'B'), items('A', 'C', 'B'))).toEqual(['C'])
  })

  it('is nothing when items only changed, moved in the list or left', () => {
    expect(arrivals(items('A', 'B'), items('B', 'A'))).toEqual([])
    expect(arrivals(items('A', 'B'), items('B'))).toEqual([])
  })

  it('includes the first note of an empty board', () => {
    expect(arrivals([], items('A'))).toEqual(['A'])
  })

  it('is nothing when a whole board loads: opening a folder is not creating', () => {
    expect(arrivals([], items('A', 'B'))).toEqual([])
  })

  it('is nothing when too many come at once (sync, import)', () => {
    const before = items('A')
    expect(arrivals(before, [...before, ...many(MAX_ARRIVALS)])).toHaveLength(MAX_ARRIVALS)
    expect(arrivals(before, [...before, ...many(MAX_ARRIVALS + 1)])).toEqual([])
  })
})

describe('createArrivals', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('starts with nothing new, whatever the board has', () => {
    const store = createArrivals(items('A', 'B'))
    expect(store.get('A')).toBeUndefined()
  })

  it('marks only the new item, and only while its animation lasts', () => {
    const store = createArrivals(items('A'))
    const heard = vi.fn()
    store.subscribe('B', heard)

    store.update(items('A', 'B'))
    expect(store.get('B')).toBe(true)
    expect(store.get('A')).toBeUndefined()
    expect(heard).toHaveBeenCalledTimes(1)

    // Um nó que sai da tela e volta é montado de novo: não pode repetir a animação.
    vi.advanceTimersByTime(ARRIVAL_MS)
    expect(store.get('B')).toBeUndefined()
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('keeps an arrival going when another update comes in the middle', () => {
    const store = createArrivals(items('A'))
    store.update(items('A', 'B'))
    vi.advanceTimersByTime(ARRIVAL_MS / 2)
    store.update(items('A', 'B', 'C'))
    expect([store.get('B'), store.get('C')]).toEqual([true, true])

    vi.advanceTimersByTime(ARRIVAL_MS / 2)
    expect([store.get('B'), store.get('C')]).toEqual([undefined, true])
    vi.advanceTimersByTime(ARRIVAL_MS / 2)
    expect(store.get('C')).toBeUndefined()
  })

  it('something removed and brought back (undo) arrives again', () => {
    const store = createArrivals(items('A', 'B'))
    store.update(items('A'))
    store.update(items('A', 'B'))
    expect(store.get('B')).toBe(true)
  })

  it('the same list again costs nothing and tells nobody', () => {
    const list = items('A')
    const store = createArrivals(list)
    const heard = vi.fn()
    store.subscribe('A', heard)
    store.update(list)
    expect(heard).not.toHaveBeenCalled()
  })
})
