import { describe, expect, it, vi } from 'vitest'
import type { NotePlotApi, SaveNoteResult } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

async function openStore(over: Partial<NotePlotApi> = {}) {
  const fake = fakeApi(over, [summary({ id: 'N1' })])
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

describe('update status', () => {
  it('starts disabled and loads the status from the main process', async () => {
    expect(createBoardStore(fakeApi().api).getState().update).toEqual({ state: 'disabled' })

    const { store } = await openStore({
      getUpdateStatus: async () => ({ state: 'ready', version: '0.2.0' })
    })

    expect(store.getState().update).toEqual({ state: 'ready', version: '0.2.0' })
  })

  it('follows the updateStatus events', async () => {
    const { store, emitUpdate } = await openStore()

    emitUpdate({ state: 'downloading', version: '0.2.0', percent: 30 })
    expect(store.getState().update).toEqual({ state: 'downloading', version: '0.2.0', percent: 30 })

    emitUpdate({ state: 'ready', version: '0.2.0' })
    expect(store.getState().update).toEqual({ state: 'ready', version: '0.2.0' })
  })

  it('a failed status request never blocks opening the folder', async () => {
    const { store } = await openStore({
      getUpdateStatus: async () => {
        throw new Error('canal fora do ar')
      }
    })

    expect(store.getState().screen).toEqual({ kind: 'board', folder: '/notas' })
    expect(store.getState().update).toEqual({ state: 'disabled' })
    expect(store.getState().error).toBeNull()
  })
})

describe('installUpdate', () => {
  it('asks the main process to restart and install', async () => {
    const installUpdate = vi.fn(async () => {})
    const { store } = await openStore({ installUpdate })

    await store.getState().installUpdate()

    expect(installUpdate).toHaveBeenCalledOnce()
  })

  it('saves the open note before restarting', async () => {
    const calls: string[] = []
    const { store } = await openStore({
      readNote: async () => ({ text: 'antes', hash: 'h1' }),
      saveNote: vi.fn(async (): Promise<SaveNoteResult> => {
        calls.push('save')
        return { ok: true, note: summary({ id: 'N1', hash: 'h2' }) }
      }),
      installUpdate: vi.fn(async () => {
        calls.push('install')
      })
    })
    await store.getState().openNote('N1')
    store.getState().editPanel('editado')

    await store.getState().installUpdate()

    expect(calls).toEqual(['save', 'install'])
  })

  it('does not restart while the open note has an unresolved conflict', async () => {
    const installUpdate = vi.fn(async () => {})
    const { store } = await openStore({
      readNote: async () => ({ text: 'antes', hash: 'h1' }),
      saveNote: async () => ({
        ok: false,
        reason: 'conflict',
        disk: { text: 'outro', hash: 'h9' }
      }),
      installUpdate
    })
    await store.getState().openNote('N1')
    store.getState().editPanel('meu')
    await store.getState().savePanel()

    await store.getState().installUpdate()

    expect(installUpdate).not.toHaveBeenCalled()
    expect(store.getState().error).toMatch(/conflito/)
  })

  it('a failure becomes an error message, not a crash', async () => {
    const { store } = await openStore({
      installUpdate: async () => {
        throw new Error('EPERM')
      }
    })

    await expect(store.getState().installUpdate()).resolves.toBeUndefined()

    expect(store.getState().error).toBe('EPERM')
  })
})
