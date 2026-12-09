// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AREA_PADDING } from '../../../core/areas'
import type { CreateAreaInput } from '../../../core/board'
import type { Area, Block } from '../../../core/model'
import type { NotePlotApi } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

const area = (over: Partial<Area> = {}): Area => ({
  id: 'A1',
  name: 'Bio',
  rect: { x: 0, y: 0, w: 1000, h: 800 },
  color: '#7fb4ec',
  space: 'notes',
  ...over
})
const created = (a: Area) => ({ area: a, notes: [], blocks: [] })
const block: Block = {
  id: 'B1',
  name: 'Casa',
  position: { x: 500, y: 100 },
  color: '#000',
  space: 'notes'
}

async function openStore(over: Partial<NotePlotApi> = {}, areas: Area[] = [area()]) {
  const notes = [
    summary({ id: 'IN', position: { x: 100, y: 100 } }),
    summary({ id: 'OUT', position: { x: 5000, y: 5000 } }),
    summary({ id: 'ST', position: { x: 100, y: 100 }, space: 'study' })
  ]
  const fake = fakeApi(
    {
      openFolder: async (folder) => ({
        ok: true,
        folder,
        snapshot: { notes, blocks: [block], links: [], areas }
      }),
      ...over
    },
    notes
  )
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

describe('areas in the store', () => {
  it('come with the folder', async () => {
    const { store } = await openStore()
    expect(store.getState().areas).toEqual({ A1: area() })
  })

  it('a board change from outside replaces them', async () => {
    const { store, emitBoardChanged } = await openStore()
    emitBoardChanged({ notes: [], blocks: [], links: [], areas: [area({ id: 'A2' })] })
    expect(Object.keys(store.getState().areas)).toEqual(['A2'])
  })
})

describe('creating an area', () => {
  it('"Nova área" puts one centered on the point, in the open tab', async () => {
    const createArea = vi.fn(async (_input: CreateAreaInput) => created(area({ id: 'NEW' })))
    const { store } = await openStore({ createArea })

    await store.getState().createArea({ x: 500, y: 400 })

    const input = createArea.mock.calls[0]![0] as Required<Pick<CreateAreaInput, 'rect' | 'space'>>
    expect(input.space).toBe('notes')
    expect(input.rect.x + input.rect.w / 2).toBe(500)
    expect(input.rect.y + input.rect.h / 2).toBe(400)
    expect(store.getState().areas.NEW).toBeDefined()
    // A área nova já abre o nome para editar.
    expect(store.getState().renamingAreaId).toBe('NEW')
    // E a câmera vai até onde ela nasceu (pode ter ido para uma vaga longe do centro).
    expect(store.getState().focus).toMatchObject({ nodeId: 'NEW', fit: true })
  })

  it('"Agrupar em área" wraps the selected notes and blocks', async () => {
    const createArea = vi.fn(async () => created(area({ id: 'G' })))
    const { store } = await openStore({ createArea })
    store.getState().setSelection(['IN', 'OUT'])
    store.getState().setSelectedBlocks(['B1'])

    await store.getState().groupSelection()

    expect(createArea).toHaveBeenCalledWith({ around: ['IN', 'OUT', 'B1'], space: 'notes' })
    expect(store.getState().renamingAreaId).toBe('G')
    expect(store.getState().focus).toMatchObject({ nodeId: 'G', fit: true })
  })

  it('cards moved out of the way by "Agrupar" take their new places, and the toast says so', async () => {
    const createArea = vi.fn(async () => ({
      area: area({ id: 'G' }),
      notes: [summary({ id: 'OUT', position: { x: 1200, y: 0 } })],
      blocks: [{ ...block, position: { x: 1200, y: 300 } }]
    }))
    const { store } = await openStore({ createArea })
    store.getState().setSelection(['IN'])

    await store.getState().groupSelection()

    expect(store.getState().notes.OUT!.position).toEqual({ x: 1200, y: 0 })
    expect(store.getState().blocks.B1!.position).toEqual({ x: 1200, y: 300 })
    expect(store.getState().toast?.message).toBe(
      'Área criada; 2 cartões fora da seleção foram afastados'
    )
  })

  it('grouping with nothing selected does nothing', async () => {
    const createArea = vi.fn(async () => created(area()))
    const { store } = await openStore({ createArea })
    await store.getState().groupSelection()
    expect(createArea).not.toHaveBeenCalled()
  })
})

describe('editing an area', () => {
  it('rename, recolor and collapse go to the folder and come back', async () => {
    const updateArea = vi.fn(async (_id: string, patch: Partial<Area>) => area(patch))
    const { store } = await openStore({ updateArea })

    await store.getState().renameArea('A1', '  Química ')
    await store.getState().recolorArea('A1', '#abcdef')
    await store.getState().toggleAreaCollapsed('A1')

    expect(updateArea.mock.calls).toEqual([
      ['A1', { name: 'Química' }],
      ['A1', { color: '#abcdef' }],
      ['A1', { collapsed: true }]
    ])
  })

  it('an empty or unchanged name is not sent', async () => {
    const updateArea = vi.fn(async () => area())
    const { store } = await openStore({ updateArea })
    await store.getState().renameArea('A1', '  ')
    await store.getState().renameArea('A1', 'Bio')
    expect(updateArea).not.toHaveBeenCalled()
  })

  it('finishing a rename clears the renaming flag', async () => {
    const createArea = vi.fn(async () => created(area({ id: 'NEW' })))
    const updateArea = vi.fn(async () => area({ id: 'NEW', name: 'X' }))
    const { store } = await openStore({ createArea, updateArea })
    await store.getState().createArea({ x: 0, y: 0 })
    await store.getState().renameArea('NEW', 'X')
    expect(store.getState().renamingAreaId).toBeNull()
  })

  it('a resize shows right away and keeps what the folder answers', async () => {
    let release!: () => void
    const answered = area({ rect: { x: 0, y: 0, w: 600, h: 500 } })
    const updateArea = vi.fn(
      () => new Promise<Area>((resolve) => (release = () => resolve(answered)))
    )
    const { store } = await openStore({ updateArea })

    const pending = store.getState().resizeArea('A1', { x: 0, y: 0, w: 900, h: 700 })
    expect(store.getState().areas.A1!.rect).toEqual({ x: 0, y: 0, w: 900, h: 700 })
    release()
    await pending

    expect(store.getState().areas.A1!.rect).toEqual(answered.rect)
  })

  it('a resize never shows a member left outside, even before the folder answers', async () => {
    const updateArea = vi.fn(() => new Promise<Area>(() => {}))
    const { store } = await openStore({ updateArea })

    void store.getState().resizeArea('A1', { x: 0, y: 0, w: 200, h: 800 })

    // O bloco B1 (x = 500, 240 de largura) é o cartão de dentro mais à direita: a borda para nele.
    expect(store.getState().areas.A1!.rect.w).toBe(500 + 240 + AREA_PADDING)
    expect(updateArea).toHaveBeenCalledWith('A1', { rect: store.getState().areas.A1!.rect })
  })

  it('a resize that fails goes back', async () => {
    const { store } = await openStore({
      updateArea: async () => {
        throw new Error('disco cheio')
      }
    })
    await store.getState().resizeArea('A1', { x: 0, y: 0, w: 300, h: 300 })
    expect(store.getState().areas.A1!.rect).toEqual(area().rect)
    expect(store.getState().error).toMatch(/disco cheio/)
  })
})

describe('moving an area', () => {
  it('moves what is inside right away (same tab only), then keeps what the folder answers', async () => {
    let release!: () => void
    const moveArea = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<NotePlotApi['moveArea']>>>(
          (resolve) =>
            (release = () =>
              resolve({
                areas: [area({ rect: { x: 100, y: 0, w: 1000, h: 800 } })],
                notes: [summary({ id: 'IN', position: { x: 200, y: 100 } })],
                blocks: [{ ...block, position: { x: 600, y: 100 } }]
              }))
        )
    )
    const { store } = await openStore({ moveArea })

    const pending = store.getState().moveArea('A1', { x: 100, y: 0 })
    const s = store.getState()
    expect(s.areas.A1!.rect.x).toBe(100)
    expect(s.notes.IN!.position).toEqual({ x: 200, y: 100 })
    expect(s.blocks.B1!.position).toEqual({ x: 600, y: 100 })
    expect(s.notes.OUT!.position).toEqual({ x: 5000, y: 5000 })
    expect(s.notes.ST!.position).toEqual({ x: 100, y: 100 })
    release()
    await pending

    expect(moveArea).toHaveBeenCalledWith('A1', { x: 100, y: 0 })
  })

  it('cards the area now sits on become members, and the area grows to hold them', async () => {
    const growAreas = vi.fn(async () => [area({ rect: { x: 4600, y: 4600, w: 1200, h: 1000 } })])
    const moveArea = vi.fn(async () => ({
      areas: [area({ rect: { x: 4600, y: 4600, w: 1000, h: 800 } })],
      notes: [],
      blocks: []
    }))
    const { store } = await openStore({ moveArea, growAreas })

    // A área vai para cima da nota OUT (em 5000, 5000).
    await store.getState().moveArea('A1', { x: 4600, y: 4600 })

    expect(growAreas).toHaveBeenCalledWith(['OUT'])
    expect(store.getState().areas.A1!.rect.w).toBe(1200)
  })

  it('a move that lands on nothing new does not ask to grow', async () => {
    const growAreas = vi.fn(async () => [])
    const { store } = await openStore({
      growAreas,
      moveArea: async () => ({
        areas: [area({ rect: { x: 0, y: 3000, w: 1000, h: 800 } })],
        notes: [],
        blocks: []
      })
    })
    await store.getState().moveArea('A1', { x: 0, y: 3000 })
    expect(growAreas).not.toHaveBeenCalled()
  })

  it('a move that fails puts everything back', async () => {
    const { store } = await openStore({
      moveArea: async () => {
        throw new Error('sem permissão')
      }
    })
    await store.getState().moveArea('A1', { x: 300, y: 300 })
    const s = store.getState()
    expect(s.areas.A1!.rect).toEqual(area().rect)
    expect(s.notes.IN!.position).toEqual({ x: 100, y: 100 })
    expect(s.blocks.B1!.position).toEqual(block.position)
  })
})

describe('areas grow when a card is dropped inside', () => {
  it('after moving a note into an area, asks it to grow', async () => {
    const growAreas = vi.fn(async () => [area({ rect: { x: 0, y: 0, w: 1300, h: 800 } })])
    const { store } = await openStore({
      growAreas,
      moveNote: async (id, position) => summary({ id, position })
    })

    // Centro em (820, 190): dentro da área de 1000 de largura, com a borda do cartão para fora.
    await store.getState().moveNote('OUT', { x: 700, y: 100 })

    expect(growAreas).toHaveBeenCalledWith(['OUT'])
    expect(store.getState().areas.A1!.rect.w).toBe(1300)
  })

  it('a note dropped outside every area does not ask anything', async () => {
    const growAreas = vi.fn(async () => [])
    const { store } = await openStore({
      growAreas,
      moveNote: async (id, position) => summary({ id, position })
    })

    await store.getState().moveNote('IN', { x: 7000, y: 7000 })

    expect(growAreas).not.toHaveBeenCalled()
  })

  it('a block dropped inside an area also makes it grow', async () => {
    const growAreas = vi.fn(async () => [])
    const { store } = await openStore({
      growAreas,
      moveBlock: async (id, position) => ({ block: { ...block, id, position }, notes: [] })
    })

    await store.getState().moveBlock('B1', { x: 850, y: 100 })

    expect(growAreas).toHaveBeenCalledWith(['B1'])
  })
})

describe('arranging an area', () => {
  it('cycles the modes like a block, and keeps grown areas', async () => {
    const arrangeArea = vi.fn(async () => ({
      notes: [summary({ id: 'IN', position: { x: 40, y: 64 } })],
      previous: [{ id: 'IN', position: { x: 100, y: 100 } }],
      areas: [area({ rect: { x: 0, y: 0, w: 1000, h: 900 } })]
    }))
    const { store } = await openStore({ arrangeArea })

    await store.getState().arrangeArea('A1')
    await store.getState().arrangeArea('A1')

    expect(arrangeArea.mock.calls.map((c) => c[1 as never])).toEqual(['grid', 'column'])
    expect(store.getState().areas.A1!.rect.h).toBe(900)
    expect(store.getState().toast?.undo).toEqual({
      kind: 'layout',
      positions: [{ id: 'IN', position: { x: 100, y: 100 } }]
    })
  })
})

describe('deleting an area', () => {
  it('removes it, keeps the notes, and offers undo', async () => {
    const deleteArea = vi.fn(async () => ({ trashId: 'T9' }))
    const { store } = await openStore({ deleteArea })

    await store.getState().deleteArea('A1')

    expect(store.getState().areas).toEqual({})
    expect(store.getState().notes.IN).toBeDefined()
    expect(store.getState().toast).toMatchObject({
      message: 'Área excluída (as notas ficaram)',
      undo: { kind: 'trash', trashId: 'T9' }
    })
  })
})

describe('reviewing an area', () => {
  it('reviews the due cards inside it, like a selection', async () => {
    const study = area({ id: 'AS', space: 'study' })
    const getStudySelection = vi.fn(async () => [])
    const { store } = await openStore({ getStudySelection }, [study])
    store.getState().setTab('study')

    await store.getState().reviewArea('AS')

    expect(getStudySelection).toHaveBeenCalledWith(['ST'])
    expect(store.getState().toast?.message).toBe('Nada vencido nesta área')
  })
})

describe('going to an area', () => {
  it('asks the canvas to fit the area', async () => {
    const { store } = await openStore()
    store.getState().focusArea('A1')
    expect(store.getState().focus).toMatchObject({ nodeId: 'A1', fit: true })
  })
})

describe('view preferences', () => {
  beforeEach(() => localStorage.clear())

  it('start from what this machine saved, and changing them saves', async () => {
    localStorage.setItem(
      'note-plot:view',
      JSON.stringify({ inheritColors: true, showMinimap: false })
    )
    const { store } = await openStore()
    expect(store.getState().inheritColors).toBe(true)

    store.getState().setShowMinimap(true)
    store.getState().setInheritColors(false)

    expect(store.getState()).toMatchObject({ inheritColors: false, showMinimap: true })
    expect(JSON.parse(localStorage.getItem('note-plot:view')!)).toEqual({
      inheritColors: false,
      showMinimap: true
    })
  })
})
