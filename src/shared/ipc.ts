// Contrato IPC entre o processo principal e a janela.
// Cada canal é uma função assíncrona; o preload expõe `createApi` e o main usa `registerHandlers`.

import type {
  BlockPatch,
  BoardSnapshot,
  CreateBlockInput,
  CreateNoteInput,
  MovedBlock,
  NoteView
} from '../core/board'
import type { Block, Id, Link, Point } from '../core/model'
import type { SearchResponse } from '../core/search'
import type { SemanticStatus } from '../core/semantic'
import type { StartupState } from '../core/startup'

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export type OpenFolderResult =
  | { ok: true; folder: string; snapshot: BoardSnapshot }
  | { ok: false; reason: 'missing'; folder: string }

export interface RecentFolder {
  folder: string
  exists: boolean
}

export interface IpcHandlers {
  getAppInfo: () => Promise<AppInfo>
  getStartup: () => Promise<StartupState>
  pickFolder: () => Promise<string | null>
  openFolder: (folder: string) => Promise<OpenFolderResult>
  createNote: (input: CreateNoteInput) => Promise<NoteView>
  updateNoteText: (id: Id, text: string) => Promise<NoteView>
  moveNote: (id: Id, position: Point) => Promise<NoteView>
  setNoteCategory: (id: Id, categoryId: Id | null) => Promise<NoteView>
  createBlock: (input: CreateBlockInput) => Promise<Block>
  updateBlock: (id: Id, patch: BlockPatch) => Promise<Block>
  moveBlock: (id: Id, position: Point) => Promise<MovedBlock>
  createLink: (fromNoteId: Id, toNoteId: Id) => Promise<Link>
  removeLink: (id: Id) => Promise<void>
  search: (query: string) => Promise<SearchResponse>
  getSemanticStatus: () => Promise<SemanticStatus>
  getRecentFolders: () => Promise<RecentFolder[]>
}

export type IpcChannel = keyof IpcHandlers

export const IPC_CHANNELS = [
  'getAppInfo',
  'getStartup',
  'pickFolder',
  'openFolder',
  'createNote',
  'updateNoteText',
  'moveNote',
  'setNoteCategory',
  'createBlock',
  'updateBlock',
  'moveBlock',
  'createLink',
  'removeLink',
  'search',
  'getSemanticStatus',
  'getRecentFolders'
] as const satisfies readonly IpcChannel[]

// Falha na compilação se algum canal de IpcHandlers ficar fora de IPC_CHANNELS.
type MissingChannels = Exclude<IpcChannel, (typeof IPC_CHANNELS)[number]>
const _allChannelsListed: [MissingChannels] extends [never] ? true : MissingChannels = true

/** Eventos do processo principal para a janela. */
export interface IpcEvents {
  /** A pasta mudou por fora (outro sistema, editor externo). */
  boardChanged: BoardSnapshot
  /** Progresso do modelo/índice de significado. */
  semanticStatus: SemanticStatus
}

export type IpcEvent = keyof IpcEvents

export const eventChannel = (event: IpcEvent): string => `event:${event}`

export interface NotePlotEvents {
  on<E extends IpcEvent>(event: E, listener: (payload: IpcEvents[E]) => void): () => void
}

export type NotePlotApi = IpcHandlers & NotePlotEvents

export type Subscribe = (channel: string, listener: (payload: unknown) => void) => () => void

export function createEvents(subscribe: Subscribe): NotePlotEvents {
  return {
    on: (event, listener) =>
      subscribe(eventChannel(event), (payload) => listener(payload as IpcEvents[typeof event]))
  }
}

export type Invoke = (channel: IpcChannel, ...args: unknown[]) => Promise<unknown>

export type Register = (
  channel: IpcChannel,
  listener: (event: unknown, ...args: unknown[]) => unknown
) => void

export function createApi(invoke: Invoke): IpcHandlers {
  const api: Record<string, (...args: unknown[]) => Promise<unknown>> = {}
  for (const channel of IPC_CHANNELS) {
    api[channel] = (...args) => invoke(channel, ...args)
  }
  return api as unknown as IpcHandlers
}

export function registerHandlers(register: Register, handlers: IpcHandlers): void {
  const missing = IPC_CHANNELS.filter((channel) => typeof handlers[channel] !== 'function')
  if (missing.length > 0) {
    throw new Error(`Handlers IPC ausentes: ${missing.join(', ')}`)
  }
  for (const channel of IPC_CHANNELS) {
    const handler = handlers[channel] as (...args: unknown[]) => unknown
    register(channel, (_event, ...args) => handler(...args))
  }
}
