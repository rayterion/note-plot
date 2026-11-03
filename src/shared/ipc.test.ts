import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS, createApi, registerHandlers, type IpcHandlers } from './ipc'

const handlers: IpcHandlers = {
  getAppInfo: async () => ({ name: 'note-plot', version: '0.0.0-test', platform: 'linux' })
}

describe('createApi', () => {
  it('exposes one method per channel', () => {
    const api = createApi(vi.fn())
    expect(Object.keys(api).sort()).toEqual([...IPC_CHANNELS].sort())
  })

  it('forwards the channel name and arguments to invoke', async () => {
    const invoke = vi.fn().mockResolvedValue({ name: 'x', version: '1', platform: 'win32' })
    const api = createApi(invoke)

    await api.getAppInfo()

    expect(invoke).toHaveBeenCalledWith('getAppInfo')
  })

  it('resolves with what invoke returns', async () => {
    const info = { name: 'x', version: '1', platform: 'win32' as const }
    const api = createApi(vi.fn().mockResolvedValue(info))

    await expect(api.getAppInfo()).resolves.toEqual(info)
  })

  it('propagates invoke failures', async () => {
    const api = createApi(vi.fn().mockRejectedValue(new Error('boom')))

    await expect(api.getAppInfo()).rejects.toThrow('boom')
  })
})

describe('registerHandlers', () => {
  it('registers every channel', () => {
    const register = vi.fn()

    registerHandlers(register, handlers)

    expect(register.mock.calls.map(([channel]) => channel).sort()).toEqual([...IPC_CHANNELS].sort())
  })

  it('drops the IPC event before calling the handler', async () => {
    const register = vi.fn()
    const getAppInfo = vi.fn().mockResolvedValue({ name: 'a', version: 'b', platform: 'linux' })

    registerHandlers(register, { ...handlers, getAppInfo })
    const listener = register.mock.calls.find(([c]) => c === 'getAppInfo')![1]
    const result = await listener({ sender: 'fake-event' })

    expect(getAppInfo).toHaveBeenCalledWith()
    expect(result).toEqual({ name: 'a', version: 'b', platform: 'linux' })
  })

  it('throws when a channel has no handler', () => {
    const incomplete = {} as IpcHandlers

    expect(() => registerHandlers(vi.fn(), incomplete)).toThrow(/getAppInfo/)
  })
})

describe('createApi + registerHandlers round trip', () => {
  it('calls the main-side handler through a fake IPC bus', async () => {
    const bus = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
    registerHandlers((channel, listener) => bus.set(channel, listener), handlers)
    const api = createApi(async (channel, ...args) => bus.get(channel)!({}, ...args))

    await expect(api.getAppInfo()).resolves.toEqual({
      name: 'note-plot',
      version: '0.0.0-test',
      platform: 'linux'
    })
  })
})
