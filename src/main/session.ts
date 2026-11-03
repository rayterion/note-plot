// Liga config local, pasta aberta e NoteBoard aos canais IPC. Sem Electron aqui: tudo vem por deps.

import type { NoteBoard } from '../core/board'
import type { LocalConfigStore } from '../core/ports'
import { decideStartup, rememberFolder } from '../core/startup'
import type { AppInfo, IpcHandlers } from '../shared/ipc'

export interface SessionDeps {
  config: LocalConfigStore
  folderExists: (folder: string) => Promise<boolean>
  pickFolder: () => Promise<string | null>
  openBoard: (folder: string) => NoteBoard
  appInfo: () => AppInfo
}

export function createSession(deps: SessionDeps): IpcHandlers {
  let board: NoteBoard | null = null

  function current(): NoteBoard {
    if (!board) throw new Error('Nenhuma pasta de notas aberta')
    return board
  }

  return {
    getAppInfo: async () => deps.appInfo(),

    getStartup: async () => decideStartup(await deps.config.load(), deps.folderExists),

    pickFolder: () => deps.pickFolder(),

    async openFolder(folder) {
      if (!(await deps.folderExists(folder))) return { ok: false, reason: 'missing', folder }
      const next = deps.openBoard(folder)
      const snapshot = await next.load()
      board = next
      await deps.config.save(rememberFolder(await deps.config.load(), folder))
      return { ok: true, folder, snapshot }
    },

    createNote: async (input) => current().createNote(input),
    updateNoteText: async (id, text) => current().updateNoteText(id, text),
    moveNote: async (id, position) => current().moveNote(id, position),
    createBlock: async (input) => current().createBlock(input),
    updateBlock: async (id, patch) => current().updateBlock(id, patch)
  }
}
