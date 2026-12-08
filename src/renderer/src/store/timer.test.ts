// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

beforeEach(() => localStorage.clear())

async function openStore() {
  const fake = fakeApi({}, [summary({ space: 'study' })])
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return store
}

describe('review timer preference in the store', () => {
  it('starts with the default (on, 30 s)', async () => {
    const store = await openStore()
    expect(store.getState().reviewTimer).toEqual({ enabled: true, seconds: 30 })
  })

  it('changing it updates the state and is remembered by the next store (reload)', async () => {
    const store = await openStore()
    store.getState().setReviewTimer({ enabled: false, seconds: 75 })
    expect(store.getState().reviewTimer).toEqual({ enabled: false, seconds: 75 })

    const reloaded = await openStore()
    expect(reloaded.getState().reviewTimer).toEqual({ enabled: false, seconds: 75 })
  })

  it('an out-of-range value is ignored, keeping the last good one', async () => {
    const store = await openStore()
    store.getState().setReviewTimer({ enabled: true, seconds: 0 })
    expect(store.getState().reviewTimer).toEqual({ enabled: true, seconds: 30 })
  })
})
