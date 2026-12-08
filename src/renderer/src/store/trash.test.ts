import { describe, expect, it, vi } from 'vitest'
import type { TrashItem } from '../../../core/board'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const item = (over: Partial<TrashItem> = {}): TrashItem => ({
  id: 'T1',
  kind: 'note',
  title: 'Prompt antigo',
  space: 'notes',
  deletedAt: '2026-11-01T10:00:00.000Z',
  noteCount: 0,
  ...over
})

async function openStore(over: Partial<NotePlotApi> = {}) {
  const fake = fakeApi(over, [summary({ id: 'N1' })])
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

describe('trash screen (store)', () => {
  it('is closed until asked; opening loads the list from the folder', async () => {
    const listTrash = vi.fn(async () => [item(), item({ id: 'T2', kind: 'block', title: 'Casa' })])
    const { store } = await openStore({ listTrash })
    expect(store.getState().trash).toBeNull()

    await store.getState().openTrash()

    expect(listTrash).toHaveBeenCalledOnce()
    expect(store.getState().trash?.map((i) => i.id)).toEqual(['T1', 'T2'])
  })

  it('restoring an item brings the board back, drops it from the list and says so', async () => {
    let inTrash = [item(), item({ id: 'T2', title: 'Outra' })]
    const restoreFromTrash = vi.fn(async (id: string) => {
      inTrash = inTrash.filter((i) => i.id !== id)
      return {
        notes: [summary({ id: 'N1' }), summary({ id: 'N9', title: 'Prompt antigo' })],
        blocks: [],
        links: [],
        areas: []
      }
    })
    const { store } = await openStore({ listTrash: async () => inTrash, restoreFromTrash })
    await store.getState().openTrash()

    await store.getState().restoreTrashItem('T1')

    expect(restoreFromTrash).toHaveBeenCalledWith('T1')
    expect(store.getState().notes.N9?.title).toBe('Prompt antigo')
    expect(store.getState().trash?.map((i) => i.id)).toEqual(['T2'])
    expect(store.getState().toast?.message).toMatch(/restaurad/i)
  })

  it('a restore that fails shows the error and keeps the list as it was', async () => {
    const { store } = await openStore({
      listTrash: async () => [item()],
      restoreFromTrash: async () => {
        throw new Error('Item não encontrado na lixeira: T1')
      }
    })
    await store.getState().openTrash()

    await store.getState().restoreTrashItem('T1')

    expect(store.getState().error).toMatch(/lixeira/)
    expect(store.getState().trash?.map((i) => i.id)).toEqual(['T1'])
  })

  it('emptying clears the list and reports how many went for good', async () => {
    const emptyTrash = vi.fn(async () => ({ removed: 2 }))
    const { store } = await openStore({
      listTrash: async () => [item(), item({ id: 'T2' })],
      emptyTrash
    })
    await store.getState().openTrash()

    await store.getState().emptyTrash()

    expect(emptyTrash).toHaveBeenCalledOnce()
    expect(store.getState().trash).toEqual([])
    expect(store.getState().toast?.message).toBe('Lixeira esvaziada · 2 itens')
  })

  it('closing hides it; opening another folder closes it too', async () => {
    const { store } = await openStore({ listTrash: async () => [item()] })
    await store.getState().openTrash()
    store.getState().closeTrash()
    expect(store.getState().trash).toBeNull()

    await store.getState().openTrash()
    await store.getState().openFolder('/outra')
    expect(store.getState().trash).toBeNull()
  })

  it('a change from outside (other machine) refreshes an open trash list', async () => {
    let inTrash = [item()]
    const { store, emitBoardChanged } = await openStore({ listTrash: async () => inTrash })
    await store.getState().openTrash()

    inTrash = [item({ id: 'T5', title: 'Excluída no outro PC' }), item()]
    emitBoardChanged({ notes: [summary({ id: 'N1' })], blocks: [], links: [], areas: [] })
    await vi.waitFor(() => expect(store.getState().trash?.map((i) => i.id)).toEqual(['T5', 'T1']))
  })
})
