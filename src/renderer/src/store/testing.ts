// API falsa para testar o store da janela sem o processo principal.

import type { BoardSummary, NoteSummary } from '../../../core/board'
import type { SemanticStatus } from '../../../core/semantic'
import type { NotePlotApi } from '../../../shared/ipc'

export function summary(over: Partial<NoteSummary> = {}): NoteSummary {
  return {
    id: 'N1',
    fileName: 'N1-oi.txt',
    position: { x: 0, y: 0 },
    categoryId: null,
    tags: [],
    createdAt: '2026-11-03T00:00:00.000Z',
    updatedAt: '2026-11-03T00:00:00.000Z',
    title: 'Oi',
    hash: 'h1',
    words: 1,
    preview: '',
    long: false,
    color: null,
    icon: null,
    ...over
  }
}

export interface FakeApi {
  api: NotePlotApi
  emitBoardChanged: (s: BoardSummary) => void
  emitSemantic: (s: SemanticStatus) => void
}

export function fakeApi(over: Partial<NotePlotApi> = {}, notes = [summary()]): FakeApi {
  const fail = async (): Promise<never> => {
    throw new Error('não esperado')
  }
  const emitters: Partial<FakeApi> = {}
  const api: NotePlotApi = {
    getAppInfo: async () => ({ name: 'note-plot', version: '1', platform: 'linux' }),
    getStartup: async () => ({ kind: 'open', folder: '/notas' }),
    pickFolder: async () => null,
    openFolder: async (folder) => ({
      ok: true,
      folder,
      snapshot: { notes, blocks: [], links: [] }
    }),
    createNote: fail,
    readNote: fail,
    saveNote: fail,
    copyNote: fail,
    setNoteStyle: fail,
    setNoteTitle: fail,
    moveNote: fail,
    setNoteCategory: fail,
    createBlock: fail,
    updateBlock: fail,
    moveBlock: fail,
    createLink: fail,
    removeLink: fail,
    search: fail,
    getSemanticStatus: async () => ({ state: 'idle' }),
    getRecentFolders: async () => [],
    on: (event, listener) => {
      if (event === 'boardChanged')
        emitters.emitBoardChanged = listener as FakeApi['emitBoardChanged']
      else emitters.emitSemantic = listener as FakeApi['emitSemantic']
      return () => {}
    },
    ...over
  }
  return {
    api,
    emitBoardChanged: (s) => emitters.emitBoardChanged?.(s),
    emitSemantic: (s) => emitters.emitSemantic?.(s)
  }
}
