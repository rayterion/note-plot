import { beforeEach, describe, expect, it } from 'vitest'
import { FakeUpdater } from './testing/memory'
import {
  createUpdates,
  nextUpdateStatus,
  updateMode,
  type UpdateService,
  type UpdateStatus
} from './update'

describe('updateMode', () => {
  it('runs in the packaged Windows app (NSIS installer)', () => {
    expect(updateMode({ isPackaged: true, platform: 'win32', env: {} })).toEqual({
      kind: 'release',
      target: 'nsis'
    })
  })

  it('runs in the packaged Linux app when launched from an AppImage', () => {
    const env = { APPIMAGE: '/home/ana/Apps/note-plot-0.1.1.AppImage' }
    expect(updateMode({ isPackaged: true, platform: 'linux', env })).toEqual({
      kind: 'release',
      target: 'appimage'
    })
  })

  it('is off for the .deb (packaged Linux without APPIMAGE): no check, so no error', () => {
    expect(updateMode({ isPackaged: true, platform: 'linux', env: {} })).toEqual({ kind: 'off' })
    expect(updateMode({ isPackaged: true, platform: 'linux', env: { APPIMAGE: '' } })).toEqual({
      kind: 'off'
    })
  })

  it('APPIMAGE only matters on Linux', () => {
    const env = { APPIMAGE: '/tmp/x.AppImage' }
    expect(updateMode({ isPackaged: true, platform: 'darwin', env })).toEqual({ kind: 'off' })
    expect(updateMode({ isPackaged: true, platform: 'win32', env })).toEqual({
      kind: 'release',
      target: 'nsis'
    })
  })

  it('is off in dev, even on Windows', () => {
    expect(updateMode({ isPackaged: false, platform: 'win32', env: {} })).toEqual({ kind: 'off' })
  })

  it('is off in dev on Linux, even with APPIMAGE set', () => {
    const env = { APPIMAGE: '/tmp/x.AppImage' }
    expect(updateMode({ isPackaged: false, platform: 'linux', env })).toEqual({ kind: 'off' })
    expect(updateMode({ isPackaged: false, platform: 'linux', env: {} })).toEqual({ kind: 'off' })
  })

  it('is off on macOS, packaged or not', () => {
    expect(updateMode({ isPackaged: true, platform: 'darwin', env: {} })).toEqual({ kind: 'off' })
    expect(updateMode({ isPackaged: false, platform: 'darwin', env: {} })).toEqual({ kind: 'off' })
  })

  it('NOTE_PLOT_UPDATES=off turns it off in the packaged app', () => {
    expect(
      updateMode({ isPackaged: true, platform: 'win32', env: { NOTE_PLOT_UPDATES: 'off' } })
    ).toEqual({ kind: 'off' })
    const env = { NOTE_PLOT_UPDATES: 'off', APPIMAGE: '/tmp/x.AppImage' }
    expect(updateMode({ isPackaged: true, platform: 'linux', env })).toEqual({ kind: 'off' })
  })

  it('a test server URL works only outside the packaged app', () => {
    const env = { NOTE_PLOT_UPDATE_URL: 'http://127.0.0.1:9999/' }
    expect(updateMode({ isPackaged: false, platform: 'linux', env })).toEqual({
      kind: 'test',
      url: 'http://127.0.0.1:9999/'
    })
    // No app instalado, ninguém redireciona as atualizações por variável de ambiente.
    expect(updateMode({ isPackaged: true, platform: 'win32', env })).toEqual({
      kind: 'release',
      target: 'nsis'
    })
    expect(updateMode({ isPackaged: true, platform: 'linux', env })).toEqual({ kind: 'off' })
  })

  it('NOTE_PLOT_UPDATES=off wins over a test server URL', () => {
    const env = { NOTE_PLOT_UPDATES: 'off', NOTE_PLOT_UPDATE_URL: 'http://127.0.0.1:9999/' }
    expect(updateMode({ isPackaged: false, platform: 'linux', env })).toEqual({ kind: 'off' })
  })
})

describe('nextUpdateStatus', () => {
  const idle: UpdateStatus = { state: 'idle' }

  it('walks check → available → downloading → ready', () => {
    let s = nextUpdateStatus(idle, { kind: 'checking' })
    expect(s).toEqual({ state: 'checking' })
    s = nextUpdateStatus(s, { kind: 'available', version: '0.2.0' })
    expect(s).toEqual({ state: 'available', version: '0.2.0' })
    s = nextUpdateStatus(s, { kind: 'progress', percent: 41.7 })
    expect(s).toEqual({ state: 'downloading', version: '0.2.0', percent: 42 })
    s = nextUpdateStatus(s, { kind: 'progress', percent: 100 })
    expect(s).toEqual({ state: 'downloading', version: '0.2.0', percent: 100 })
    s = nextUpdateStatus(s, { kind: 'downloaded', version: '0.2.0' })
    expect(s).toEqual({ state: 'ready', version: '0.2.0' })
  })

  it('no update: back to idle', () => {
    const s = nextUpdateStatus({ state: 'checking' }, { kind: 'not-available' })
    expect(s).toEqual({ state: 'idle' })
  })

  it('an error replaces checking or downloading', () => {
    const err = { kind: 'error', message: 'net::ERR_INTERNET_DISCONNECTED' } as const
    expect(nextUpdateStatus({ state: 'checking' }, err)).toEqual({
      state: 'error',
      message: 'net::ERR_INTERNET_DISCONNECTED'
    })
    expect(nextUpdateStatus({ state: 'downloading', version: '0.2.0', percent: 10 }, err)).toEqual({
      state: 'error',
      message: 'net::ERR_INTERNET_DISCONNECTED'
    })
  })

  it('a later check never hides an update that is already downloaded', () => {
    const ready: UpdateStatus = { state: 'ready', version: '0.2.0' }
    expect(nextUpdateStatus(ready, { kind: 'checking' })).toBe(ready)
    expect(nextUpdateStatus(ready, { kind: 'not-available' })).toBe(ready)
    expect(nextUpdateStatus(ready, { kind: 'error', message: 'offline' })).toBe(ready)
  })

  it('a newer version found later replaces the ready one', () => {
    const s = nextUpdateStatus(
      { state: 'ready', version: '0.2.0' },
      { kind: 'available', version: '0.3.0' }
    )
    expect(s).toEqual({ state: 'available', version: '0.3.0' })
  })

  it('progress without a known version still shows downloading', () => {
    expect(nextUpdateStatus({ state: 'checking' }, { kind: 'progress', percent: 5 })).toEqual({
      state: 'downloading',
      version: null,
      percent: 5
    })
  })

  it('a new check clears an old error', () => {
    const s = nextUpdateStatus({ state: 'error', message: 'x' }, { kind: 'checking' })
    expect(s).toEqual({ state: 'checking' })
  })
})

describe('createUpdates', () => {
  let updater: FakeUpdater
  let statuses: UpdateStatus[]
  let updates: UpdateService

  beforeEach(() => {
    updater = new FakeUpdater()
    statuses = []
    updates = createUpdates({ updater, onStatus: (s) => statuses.push(s) })
  })

  it('starts idle and does nothing until asked', () => {
    expect(updates.status()).toEqual({ state: 'idle' })
    expect(updater.checks).toBe(0)
  })

  it('follows the updater events and tells the window each change', async () => {
    updater.onCheck = () => {
      updater.emit({ kind: 'checking' })
      updater.emit({ kind: 'available', version: '0.2.0' })
      updater.emit({ kind: 'progress', percent: 50 })
      updater.emit({ kind: 'downloaded', version: '0.2.0' })
    }
    await updates.check()
    expect(statuses.map((s) => s.state)).toEqual(['checking', 'available', 'downloading', 'ready'])
    expect(updates.status()).toEqual({ state: 'ready', version: '0.2.0' })
  })

  it('no update: ends idle', async () => {
    updater.onCheck = () => {
      updater.emit({ kind: 'checking' })
      updater.emit({ kind: 'not-available' })
    }
    await updates.check()
    expect(updates.status()).toEqual({ state: 'idle' })
  })

  it('never rejects: a failed check becomes an error status', async () => {
    updater.onCheck = () => {
      throw new Error('getaddrinfo ENOTFOUND github.com')
    }
    await expect(updates.check()).resolves.toBeUndefined()
    expect(updates.status()).toEqual({
      state: 'error',
      message: 'getaddrinfo ENOTFOUND github.com'
    })
  })

  it('does not report the same error twice when the updater also emits it', async () => {
    updater.onCheck = () => {
      updater.emit({ kind: 'error', message: 'HttpError: 404' })
      throw new Error('HttpError: 404')
    }
    await updates.check()
    expect(statuses).toEqual([{ state: 'error', message: 'HttpError: 404' }])
  })

  it('does not notify when nothing changed', async () => {
    updater.onCheck = () => updater.emit({ kind: 'not-available' })
    await updates.check()
    expect(statuses).toEqual([])
  })

  it('install only when an update is ready', async () => {
    updates.install()
    expect(updater.installs).toBe(0)

    updater.onCheck = () => updater.emit({ kind: 'downloaded', version: '0.2.0' })
    await updates.check()
    updates.install()
    expect(updater.installs).toBe(1)
  })

  it('install never throws', async () => {
    updater.onCheck = () => updater.emit({ kind: 'downloaded', version: '0.2.0' })
    await updates.check()
    updater.onInstall = () => {
      throw new Error('EPERM')
    }
    expect(() => updates.install()).not.toThrow()
    expect(updates.status()).toEqual({ state: 'error', message: 'EPERM' })
  })

  it('a check while another runs reuses it', async () => {
    let release = () => {}
    updater.onCheck = () => new Promise<void>((r) => (release = r))
    const a = updates.check()
    const b = updates.check()
    release()
    await Promise.all([a, b])
    expect(updater.checks).toBe(1)
  })

  it('dispose stops listening to the updater', async () => {
    updates.dispose()
    updater.emit({ kind: 'checking' })
    expect(statuses).toEqual([])
  })
})
