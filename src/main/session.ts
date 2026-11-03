// Liga config local, pasta aberta e NoteBoard aos canais IPC. Sem Electron aqui: tudo vem por deps.

import type { BoardSnapshot, NoteBoard } from '../core/board'
import type { FolderWatcher, LocalConfigStore, Unsubscribe } from '../core/ports'
import { parseQuery } from '../core/query'
import type { Search } from '../core/search'
import type { SemanticHit, SemanticIndex, SemanticStatus } from '../core/semantic'
import { decideStartup, rememberFolder } from '../core/startup'
import type { AppInfo, IpcHandlers } from '../shared/ipc'

export interface SessionDeps {
  config: LocalConfigStore
  folderExists: (folder: string) => Promise<boolean>
  pickFolder: () => Promise<string | null>
  openBoard: (folder: string) => NoteBoard
  appInfo: () => AppInfo
  watcher: FolderWatcher
  /** Avisa a janela de que a pasta mudou por fora. */
  notify: (snapshot: BoardSnapshot) => void
  onError?: (error: unknown) => void
  /** Um índice novo por pasta aberta. */
  createSearch: () => Search
  now: () => Date
  /** Índice de significado da pasta; ausente = busca semântica desligada. */
  createSemantic?: (folder: string, onStatus: (status: SemanticStatus) => void) => SemanticIndex
  notifySemantic?: (status: SemanticStatus) => void
}

const MIN_SEMANTIC_CHARS = 3

export interface Session extends IpcHandlers {
  dispose(): void
}

export function createSession(deps: SessionDeps): Session {
  let board: NoteBoard | null = null
  let search: Search | null = null
  let semantic: SemanticIndex | null = null
  let semanticStatus: SemanticStatus = { state: 'idle' }
  let stopWatching: Unsubscribe | null = null
  let reloadQueued = false

  // Uma operação por vez: evita que uma releitura troque o estado no meio de uma gravação.
  let chain: Promise<unknown> = Promise.resolve()
  function exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn, fn)
    chain = run.catch(() => {})
    return run
  }

  function current(): NoteBoard {
    if (!board) throw new Error('Nenhuma pasta de notas aberta')
    return board
  }

  function syncSemantic(target: NoteBoard): void {
    if (semantic && board === target) void semantic.sync(target.snapshot().notes)
  }

  const onBoard =
    <A extends unknown[], R>(fn: (b: NoteBoard, ...args: A) => Promise<R>) =>
    (...args: A): Promise<R> =>
      exclusive(async () => {
        const b = current()
        const result = await fn(b, ...args)
        syncSemantic(b)
        return result
      })

  async function semanticHits(query: string): Promise<SemanticHit[]> {
    const text = parseQuery(query, deps.now()).text
    if (!semantic || text.length < MIN_SEMANTIC_CHARS) return []
    try {
      return await semantic.search(text)
    } catch (error) {
      deps.onError?.(error)
      return []
    }
  }

  function scheduleReload(target: NoteBoard): void {
    if (reloadQueued) return
    reloadQueued = true
    void exclusive(async () => {
      reloadQueued = false
      if (board !== target) return
      const { changed, snapshot } = await target.reload()
      if (changed && board === target) {
        deps.notify(snapshot)
        syncSemantic(target)
      }
    }).catch((error) => deps.onError?.(error))
  }

  return {
    getAppInfo: async () => deps.appInfo(),

    getStartup: async () => decideStartup(await deps.config.load(), deps.folderExists),

    pickFolder: () => deps.pickFolder(),

    openFolder: (folder) =>
      exclusive(async () => {
        if (!(await deps.folderExists(folder))) return { ok: false, reason: 'missing', folder }
        const next = deps.openBoard(folder)
        const snapshot = await next.load()
        stopWatching?.()
        board = next
        search = deps.createSearch()
        const index = deps.createSemantic?.(folder, (status) => {
          if (semantic !== index) return
          semanticStatus = status
          deps.notifySemantic?.(status)
        })
        semantic = index ?? null
        syncSemantic(next)
        stopWatching = deps.watcher.watch(folder, () => scheduleReload(next))
        await deps.config.save(rememberFolder(await deps.config.load(), folder))
        return { ok: true, folder, snapshot } as const
      }),

    createNote: onBoard((b, input) => b.createNote(input)),
    updateNoteText: onBoard((b, id, text) => b.updateNoteText(id, text)),
    moveNote: onBoard((b, id, position) => b.moveNote(id, position)),
    setNoteCategory: onBoard((b, id, categoryId) => b.setNoteCategory(id, categoryId)),
    createBlock: onBoard((b, input) => b.createBlock(input)),
    updateBlock: onBoard((b, id, patch) => b.updateBlock(id, patch)),
    moveBlock: onBoard((b, id, position) => b.moveBlock(id, position)),
    createLink: onBoard((b, from, to) => b.createLink(from, to)),
    removeLink: onBoard((b, id) => b.removeLink(id)),

    async search(query) {
      // O vetor da consulta é calculado fora da fila: não espera gravações nem as atrasa.
      const hits = await semanticHits(query)
      return exclusive(async () =>
        board && search
          ? search.query(query, board.snapshot(), deps.now(), hits)
          : { results: [], matches: [], total: 0, warnings: [] }
      )
    },

    getSemanticStatus: async () => semanticStatus,

    async getRecentFolders() {
      const { recentFolders } = await deps.config.load()
      return Promise.all(
        recentFolders.map(async (folder) => ({ folder, exists: await deps.folderExists(folder) }))
      )
    },

    dispose() {
      stopWatching?.()
      stopWatching = null
    }
  }
}
