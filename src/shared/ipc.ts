// Contrato IPC entre o processo principal e a janela.
// Cada canal é uma função assíncrona; o preload expõe `createApi` e o main usa `registerHandlers`.

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export interface IpcHandlers {
  getAppInfo: () => Promise<AppInfo>
}

export type IpcChannel = keyof IpcHandlers

export const IPC_CHANNELS = ['getAppInfo'] as const satisfies readonly IpcChannel[]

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
