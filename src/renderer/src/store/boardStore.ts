// Estado da janela. Fala com o processo principal só pela NotePlotApi.

import { createStore, type StoreApi } from 'zustand/vanilla'
import type { NoteView } from '../../../core/board'
import type { Block, Id, Link, Point } from '../../../core/model'
import type { NotePlotApi, OpenFolderResult } from '../../../shared/ipc'

export type Screen =
  | { kind: 'loading' }
  | { kind: 'choose'; reason: 'first-run' }
  | { kind: 'choose'; reason: 'missing'; missingFolder: string }
  | { kind: 'board'; folder: string }

export interface BoardState {
  screen: Screen
  notes: Record<Id, NoteView>
  blocks: Record<Id, Block>
  links: Link[]
  error: string | null

  init(): Promise<void>
  chooseFolder(): Promise<void>
  createNote(position: Point): Promise<void>
  addNoteToBlock(blockId: Id): Promise<void>
  editNoteText(id: Id, text: string): Promise<void>
  moveNote(id: Id, position: Point): Promise<void>
  createBlock(position: Point): Promise<void>
  renameBlock(id: Id, name: string): Promise<void>
  moveBlock(id: Id, position: Point): Promise<void>
  dismissError(): void
}

export type BoardStore = StoreApi<BoardState>

const NEW_BLOCK_NAME = 'Nova categoria'

const byId = <T extends { id: Id }>(items: T[]): Record<Id, T> =>
  Object.fromEntries(items.map((i) => [i.id, i]))

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export function createBoardStore(api: NotePlotApi): BoardStore {
  return createStore<BoardState>()((set, get) => {
    function applyOpen(result: OpenFolderResult): void {
      if (!result.ok) {
        set({ screen: { kind: 'choose', reason: 'missing', missingFolder: result.folder } })
        return
      }
      const { notes, blocks, links } = result.snapshot
      set({
        screen: { kind: 'board', folder: result.folder },
        notes: byId(notes),
        blocks: byId(blocks),
        links
      })
    }

    const putNote = (note: NoteView) => set({ notes: { ...get().notes, [note.id]: note } })
    const putBlock = (block: Block) => set({ blocks: { ...get().blocks, [block.id]: block } })

    async function attempt(action: () => Promise<void>, onError?: () => void): Promise<void> {
      try {
        await action()
      } catch (error) {
        onError?.()
        set({ error: message(error) })
      }
    }

    return {
      screen: { kind: 'loading' },
      notes: {},
      blocks: {},
      links: [],
      error: null,

      init: () =>
        attempt(async () => {
          const startup = await api.getStartup()
          if (startup.kind === 'open') applyOpen(await api.openFolder(startup.folder))
          else set({ screen: startup })
        }),

      chooseFolder: () =>
        attempt(async () => {
          const folder = await api.pickFolder()
          if (folder) applyOpen(await api.openFolder(folder))
        }),

      createNote: (position) => attempt(async () => putNote(await api.createNote({ position }))),

      addNoteToBlock: (blockId) =>
        attempt(async () => putNote(await api.createNote({ categoryId: blockId }))),

      editNoteText(id, text) {
        const current = get().notes[id]
        if (!current || current.text === text) return Promise.resolve()
        // O texto fica visível mesmo se a gravação falhar, para o usuário não perdê-lo.
        putNote({ ...current, text })
        return attempt(async () => putNote(await api.updateNoteText(id, text)))
      },

      moveNote(id, position) {
        const current = get().notes[id]
        if (!current) return Promise.resolve()
        putNote({ ...current, position })
        return attempt(
          async () => void (await api.moveNote(id, position)),
          () => putNote({ ...get().notes[id]!, position: current.position })
        )
      },

      createBlock: (position) =>
        attempt(async () => putBlock(await api.createBlock({ name: NEW_BLOCK_NAME, position }))),

      renameBlock(id, name) {
        const trimmed = name.trim()
        if (!trimmed || get().blocks[id]?.name === trimmed) return Promise.resolve()
        return attempt(async () => putBlock(await api.updateBlock(id, { name: trimmed })))
      },

      moveBlock(id, position) {
        const current = get().blocks[id]
        if (!current) return Promise.resolve()
        putBlock({ ...current, position })
        return attempt(
          async () => void (await api.updateBlock(id, { position })),
          () => putBlock({ ...get().blocks[id]!, position: current.position })
        )
      },

      dismissError: () => set({ error: null })
    }
  })
}
