import { describe, expect, it, vi } from 'vitest'
import {
  IPC_CHANNELS,
  createApi,
  createEvents,
  eventChannel,
  registerHandlers,
  type IpcHandlers
} from './ipc'

const unused = async (): Promise<never> => {
  throw new Error('não usado neste teste')
}

const handlers: IpcHandlers = {
  getAppInfo: async () => ({ name: 'note-plot', version: '0.0.0-test', platform: 'linux' }),
  getStartup: unused,
  pickFolder: unused,
  openFolder: unused,
  createNote: unused,
  readNote: unused,
  saveNote: unused,
  copyNote: unused,
  getTemplateVars: unused,
  setNoteStyle: unused,
  setNoteTags: unused,
  duplicateNote: unused,
  toggleNoteCheck: unused,
  listNoteVersions: unused,
  readNoteVersion: unused,
  restoreNoteVersion: unused,
  setNoteHighlights: unused,
  getToday: unused,
  setNoteTitle: unused,
  moveNote: unused,
  addNoteCategory: unused,
  arrangeBlock: unused,
  arrangeAll: unused,
  placeNotes: unused,
  removeNoteCategory: unused,
  moveNoteCategory: unused,
  createBlock: unused,
  updateBlock: unused,
  moveBlock: unused,
  createArea: unused,
  updateArea: unused,
  moveArea: unused,
  growAreas: unused,
  arrangeArea: unused,
  deleteArea: unused,
  createLink: unused,
  removeLink: unused,
  search: unused,
  setNoteSpace: unused,
  deleteNote: unused,
  deleteBlock: unused,
  restoreFromTrash: unused,
  listTrash: unused,
  emptyTrash: unused,
  getStudyQueue: unused,
  getStudySections: unused,
  getStudySelection: unused,
  getStudyStats: unused,
  getStudyCard: unused,
  getMemoryMap: unused,
  getStudyBadges: unused,
  reviewCard: unused,
  undoReview: unused,
  suspendCard: unused,
  buryCard: unused,
  getStudySettings: unused,
  setStudySettings: unused,
  getPhoneSync: unused,
  setPhoneSync: unused,
  syncPhone: unused,
  getSemanticStatus: unused,
  getRecentFolders: unused,
  getUpdateStatus: unused,
  installUpdate: unused,
  getAiStatus: unused,
  stopAiMode: unused,
  copyAiPrompt: unused,
  openExternal: unused,
  getTheme: async () => 'system',
  setTheme: unused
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

  it('forwards every argument in order', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const api = createApi(invoke)

    await api.moveNote('n1', { x: 1, y: 2 })

    expect(invoke).toHaveBeenCalledWith('moveNote', 'n1', { x: 1, y: 2 })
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

  it('passes arguments through to the handler', async () => {
    const register = vi.fn()
    const moveNote = vi.fn().mockResolvedValue('ok')

    registerHandlers(register, { ...handlers, moveNote })
    const listener = register.mock.calls.find(([c]) => c === 'moveNote')![1]
    await listener({}, 'n1', { x: 3, y: 4 })

    expect(moveNote).toHaveBeenCalledWith('n1', { x: 3, y: 4 })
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

describe('createEvents', () => {
  it('subscribes on a channel distinct from the invoke channels', () => {
    const subscribe = vi.fn().mockReturnValue(() => {})
    createEvents(subscribe).on('boardChanged', () => {})

    const [channel] = subscribe.mock.calls[0]!
    expect(channel).toBe(eventChannel('boardChanged'))
    expect(IPC_CHANNELS as readonly string[]).not.toContain(channel)
  })

  it('delivers the payload to the listener', () => {
    let deliver: (payload: unknown) => void = () => {}
    const events = createEvents((_channel, listener) => {
      deliver = listener
      return () => {}
    })
    const listener = vi.fn()
    events.on('boardChanged', listener)

    const snapshot = { notes: [], blocks: [], links: [], areas: [] }
    deliver(snapshot)

    expect(listener).toHaveBeenCalledWith(snapshot)
  })

  it('returns the unsubscribe function', () => {
    const unsubscribe = vi.fn()
    const off = createEvents(() => unsubscribe).on('boardChanged', () => {})

    off()

    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})
