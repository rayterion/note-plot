// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBoardStore } from './boardStore'
import { fakeApi } from './testing'

beforeEach(() => localStorage.clear())

describe('appearance', () => {
  it('reads the saved theme on init', async () => {
    const store = createBoardStore(fakeApi({ getTheme: async () => 'dark' }).api)
    await store.getState().init()
    await vi.waitFor(() => expect(store.getState().theme).toBe('dark'))
  })

  it('changes the theme through the main process', async () => {
    const setTheme = vi.fn(async () => {})
    const store = createBoardStore(fakeApi({ setTheme }).api)
    await store.getState().setTheme('dark')
    expect(setTheme).toHaveBeenCalledWith('dark')
    expect(store.getState().theme).toBe('dark')
  })

  it('goes back to the old theme if it could not be changed', async () => {
    const store = createBoardStore(
      fakeApi({
        setTheme: async () => {
          throw new Error('disco cheio')
        }
      }).api
    )
    await store.getState().setTheme('dark')
    expect(store.getState().theme).toBe('system')
    expect(store.getState().error).toContain('disco cheio')
  })

  it('comfort is remembered on this machine and applied at once', () => {
    const store = createBoardStore(fakeApi().api)
    store.getState().setComfort('soft')
    expect(store.getState().comfort).toBe('soft')
    expect(document.documentElement.dataset['comfort']).toBe('soft')
    expect(createBoardStore(fakeApi().api).getState().comfort).toBe('soft')
  })
})
