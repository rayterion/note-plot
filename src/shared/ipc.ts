// Contrato IPC entre o processo principal e a janela.
// Cada canal é uma função assíncrona; o preload expõe `createApi` e o main usa `registerHandlers`.

import type {
  BlockPatch,
  BoardSnapshot,
  CreateBlockInput,
  CreateNoteInput,
  NoteView
} from '../core/board'
import type { Block, Id, Point } from '../core/model'
import type { StartupState } from '../core/startup'

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export type OpenFolderResult =
  | { ok: true; folder: string; snapshot: BoardSnapshot }
  | { ok: false; reason: 'missing'; folder: string }

export interface IpcHandlers {
  getAppInfo: () => Promise<AppInfo>
  getStartup: () => Promise<StartupState>
  pickFolder: () => Promise<string | null>
  openFolder: (folder: string) => Promise<OpenFolderResult>
  createNote: (input: CreateNoteInput) => Promise<NoteView>
  updateNoteText: (id: Id, text: string) => Promise<NoteView>
  moveNote: (id: Id, position: Point) => Promise<NoteView>
  createBlock: (input: CreateBlockInput) => Promise<Block>
  updateBlock: (id: Id, patch: BlockPatch) => Promise<Block>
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
  'createBlock',
  'updateBlock'
] as const satisfies readonly IpcChannel[]

// Falha na compilação se algum canal de IpcHandlers ficar fora de IPC_CHANNELS.
type MissingChannels = Exclude<IpcChannel, (typeof IPC_CHANNELS)[number]>
const _allChannelsListed: [MissingChannels] extends [never] ? true : MissingChannels = true

export type NotePlotApi = IpcHandlers

export type Invoke = (channel: IpcChannel, ...args: unknown[]) => Promise<unknown>

export type Register = (
  channel: IpcChannel,
  listener: (event: unknown, ...args: unknown[]) => unknown
) => void

export function createApi(invoke: Invoke): NotePlotApi {
  const api: Record<string, (...args: unknown[]) => Promise<unknown>> = {}
  for (const channel of IPC_CHANNELS) {
    api[channel] = (...args) => invoke(channel, ...args)
  }
  return api as unknown as NotePlotApi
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
