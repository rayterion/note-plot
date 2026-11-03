import {
  configureRequestOptions,
  configureRequestUrl,
  HttpExecutor,
  type DownloadOptions
} from 'builder-util-runtime'
import { AppImageUpdater, NsisUpdater, type AppUpdater } from 'electron-updater'
import type { AppAdapter } from 'electron-updater/out/AppAdapter'
import { EventEmitter } from 'node:events'
import { chmod, readdir, readFile, writeFile } from 'node:fs/promises'
import { request, type ClientRequest } from 'node:http'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateEvent } from '../../core/ports'
import { createUpdates, type UpdateStatus } from '../../core/update'
import { ElectronUpdater, updateConfigYml } from './ElectronUpdater'
import { useTempDir } from './testing'
import { startUpdateServer, sha512, type TestUpdateServer } from './testUpdateServer'

const tempDir = useTempDir()

/**
 * HTTP do Node no lugar do `net` do Electron (os testes rodam fora do Electron).
 * O download é o mesmo do ElectronHttpExecutor do electron-updater.
 */
class NodeHttpExecutor extends HttpExecutor<ClientRequest> {
  createRequest(options: object, callback: (response: unknown) => void): ClientRequest {
    return request(options, callback)
  }

  download(url: URL, destination: string, options: DownloadOptions): Promise<string> {
    return options.cancellationToken.createPromise((resolve, reject, onCancel) => {
      const requestOptions = { headers: options.headers || undefined }
      configureRequestUrl(url, requestOptions)
      configureRequestOptions(requestOptions)
      this.doDownload(
        requestOptions,
        {
          destination,
          options,
          onCancel,
          callback: (error) => (error == null ? resolve(destination) : reject(error)),
          responseHandler: null
        },
        0
      )
    })
  }
}

/** O "app instalado" que o electron-updater enxerga. `onQuit` guarda o gancho de "instalar ao fechar". */
function fakeApp(
  version: string,
  dir: string,
  onQuit: (handler: (exitCode: number) => void) => void = () => {}
): AppAdapter {
  return {
    version,
    name: 'note-plot',
    isPackaged: true,
    appUpdateConfigPath: join(dir, 'app-update.yml'),
    userDataPath: join(dir, 'userData'),
    baseCachePath: join(dir, 'cache'),
    whenReady: async () => {},
    relaunch: () => {},
    quit: () => {},
    onQuit
  }
}

const silent = () => {}

let server: TestUpdateServer | null = null
afterEach(async () => {
  await server?.close()
  server = null
})

/** O atualizador real (NSIS) apontado para o servidor local, atrás do adaptador e do núcleo. */
async function setup(installed: string, url: string) {
  const dir = await tempDir()
  // Como o app-update.yml que o electron-builder grava no app instalado (lá o provedor é o GitHub).
  await writeFile(join(dir, 'app-update.yml'), updateConfigYml(url))
  const nsis = new NsisUpdater(undefined, fakeApp(installed, dir))
  // O provedor é criado no primeiro check, com o executor HTTP do momento.
  ;(nsis as unknown as { httpExecutor: HttpExecutor<ClientRequest> }).httpExecutor =
    new NodeHttpExecutor()
  const adapter = new ElectronUpdater(nsis, silent)
  const events: UpdateEvent[] = []
  adapter.onEvent((e) => events.push(e))
  const statuses: UpdateStatus[] = []
  const updates = createUpdates({ updater: adapter, onStatus: (s) => statuses.push(s) })
  return { dir, nsis, adapter, events, statuses, updates }
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name))
}

// O electron-updater tenta de novo por ~3 s antes de desistir de um servidor fora do ar.
describe('ElectronUpdater against a local update server', () => {
  const installer = Buffer.from('MZ instalador de mentira '.repeat(4000))

  it('newer version: checks, downloads and ends ready to install', async () => {
    server = await startUpdateServer({ version: '0.2.0', installer })
    const { dir, events, updates } = await setup('0.1.0', server.url)

    await updates.check()

    expect(updates.status()).toEqual({ state: 'ready', version: '0.2.0' })
    expect(events[0]).toEqual({ kind: 'checking' })
    expect(events).toContainEqual({ kind: 'available', version: '0.2.0' })
    expect(events.at(-1)).toEqual({ kind: 'downloaded', version: '0.2.0' })
    expect(server.requests).toContain('/Note-Plot-Setup-0.2.0.exe')

    // O instalador baixado fica no cache, idêntico ao publicado.
    const files = await filesUnder(join(dir, 'cache'))
    const downloaded = await Promise.all(files.map((f) => readFile(f)))
    expect(downloaded.some((b) => sha512(b) === sha512(installer))).toBe(true)
  })

  it('same version: no update, nothing downloaded', async () => {
    server = await startUpdateServer({ version: '0.1.0', installer })
    const { events, updates } = await setup('0.1.0', server.url)

    await updates.check()

    expect(updates.status()).toEqual({ state: 'idle' })
    expect(events).toContainEqual({ kind: 'not-available' })
    expect(server.requests.some((p) => p.endsWith('.exe'))).toBe(false)
  })

  it('older published version: never downgrades', async () => {
    server = await startUpdateServer({ version: '0.0.9', installer })
    const { updates } = await setup('0.1.0', server.url)

    await updates.check()

    expect(updates.status()).toEqual({ state: 'idle' })
    expect(server.requests.some((p) => p.endsWith('.exe'))).toBe(false)
  })

  it('compares versions as semver, not as text (0.10.0 > 0.9.0)', async () => {
    server = await startUpdateServer({ version: '0.10.0', installer })
    const { updates } = await setup('0.9.0', server.url)

    await updates.check()

    expect(updates.status()).toEqual({ state: 'ready', version: '0.10.0' })
  })

  it('no release published yet (404): error status, check does not reject', async () => {
    server = await startUpdateServer(null)
    const { updates } = await setup('0.1.0', server.url)

    await expect(updates.check()).resolves.toBeUndefined()

    expect(updates.status().state).toBe('error')
  })

  it('server unreachable: error status, check does not reject', async () => {
    server = await startUpdateServer(null)
    const url = server.url
    await server.close()
    server = null
    const { updates } = await setup('0.1.0', url)

    await expect(updates.check()).resolves.toBeUndefined()

    expect(updates.status().state).toBe('error')
  }, 20_000)

  it('corrupted download (hash mismatch): error, never ready', async () => {
    server = await startUpdateServer({
      version: '0.2.0',
      installer,
      sha512: sha512(Buffer.from('outro arquivo'))
    })
    const { statuses, updates } = await setup('0.1.0', server.url)

    await updates.check()

    expect(updates.status().state).toBe('error')
    expect(statuses.some((s) => s.state === 'ready')).toBe(false)
  })

  it('a failed check can be retried', async () => {
    server = await startUpdateServer(null)
    const url = server.url
    await server.close()
    const { updates } = await setup('0.1.0', url)
    await updates.check()
    expect(updates.status().state).toBe('error')

    // Volta a rede: o mesmo endereço passa a ter a release.
    const port = Number(new URL(url).port)
    server = await startUpdateServer({ version: '0.2.0', installer }, port)
    await updates.check()

    expect(updates.status()).toEqual({ state: 'ready', version: '0.2.0' })
  }, 20_000)
})

describe('updateConfigYml', () => {
  it('generic provider at the given URL, with its own cache folder', () => {
    expect(updateConfigYml('http://127.0.0.1:1234/')).toBe(
      'provider: generic\nurl: http://127.0.0.1:1234/\nupdaterCacheDirName: note-plot-updater\n'
    )
  })
})

describe('ElectronUpdater wiring', () => {
  /** Só o que o adaptador usa do AppUpdater. */
  class StubAppUpdater extends EventEmitter {
    autoDownload = false
    autoInstallOnAppQuit = false
    logger: unknown = undefined
    checkForUpdates = vi.fn(async () => null)
    quitAndInstall = vi.fn()
  }

  const make = () => {
    const stub = new StubAppUpdater()
    const adapter = new ElectronUpdater(stub as unknown as AppUpdater, silent)
    return { stub, adapter }
  }

  it('downloads by itself and installs on quit', () => {
    const { stub } = make()
    expect(stub.autoDownload).toBe(true)
    expect(stub.autoInstallOnAppQuit).toBe(true)
  })

  it('install now: silent install, then reopen the app', () => {
    const { stub, adapter } = make()
    adapter.quitAndInstall()
    expect(stub.quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  it('translates the library events', () => {
    const { stub, adapter } = make()
    const events: UpdateEvent[] = []
    adapter.onEvent((e) => events.push(e))

    stub.emit('checking-for-update')
    stub.emit('update-available', { version: '0.2.0' })
    stub.emit('download-progress', { percent: 12.5, transferred: 1, total: 8 })
    stub.emit('update-downloaded', { version: '0.2.0' })
    stub.emit('update-not-available', { version: '0.1.0' })
    stub.emit('error', new Error('boom'))

    expect(events).toEqual([
      { kind: 'checking' },
      { kind: 'available', version: '0.2.0' },
      { kind: 'progress', percent: 12.5 },
      { kind: 'downloaded', version: '0.2.0' },
      { kind: 'not-available' },
      { kind: 'error', message: 'boom' }
    ])
  })

  it('unsubscribing stops the events', () => {
    const { stub, adapter } = make()
    const events: UpdateEvent[] = []
    const stop = adapter.onEvent((e) => events.push(e))
    stop()
    stub.emit('checking-for-update')
    expect(events).toEqual([])
  })

  it('a failed download rejects the check (the core turns it into a status)', async () => {
    const { stub, adapter } = make()
    stub.checkForUpdates.mockImplementation(
      async () => ({ downloadPromise: Promise.reject(new Error('ECONNRESET')) }) as never
    )
    await expect(adapter.check()).rejects.toThrow('ECONNRESET')
  })

  it('no update info (updater inactive): check resolves', async () => {
    const { adapter } = make()
    await expect(adapter.check()).resolves.toBeUndefined()
  })
})

describe.skipIf(process.platform !== 'linux')(
  'AppImage updater against a local update server',
  () => {
    /**
     * Um "AppImage" que é um script: ao ser executado (o atualizador roda o novo depois de trocar o
     * arquivo), grava a versão e o modo de instalação num arquivo de marca.
     */
    const fakeAppImage = (version: string, marker: string) =>
      Buffer.from(
        `#!/bin/sh\necho "${version} exit=$APPIMAGE_EXIT_AFTER_INSTALL" > '${marker}'\n` +
          '# '.repeat(20_000) +
          '\n'
      )

    async function setupAppImage(installed: string, appImageName: string) {
      const dir = await tempDir()
      await writeFile(join(dir, 'app-update.yml'), updateConfigYml(server!.url))
      const appImage = join(dir, appImageName)
      await writeFile(appImage, fakeAppImage(installed, join(dir, 'ran')))
      await chmod(appImage, 0o755)
      vi.stubEnv('APPIMAGE', appImage)
      let quitHook: ((exitCode: number) => void) | null = null
      const updater = new AppImageUpdater(
        undefined,
        fakeApp(installed, dir, (handler) => (quitHook = handler))
      )
      ;(updater as unknown as { httpExecutor: HttpExecutor<ClientRequest> }).httpExecutor =
        new NodeHttpExecutor()
      const updates = createUpdates({
        updater: new ElectronUpdater(updater, silent),
        onStatus: () => {}
      })
      return { dir, appImage, updates, quit: () => quitHook?.(0) }
    }

    afterEach(() => {
      vi.unstubAllEnvs()
    })

    it('downloads the newer AppImage and, on quit, puts it in place of the old one', async () => {
      const dirForMarker = await tempDir()
      const newer = fakeAppImage('0.2.0', join(dirForMarker, 'ran'))
      server = await startUpdateServer({
        version: '0.2.0',
        installer: newer,
        fileName: 'note-plot-0.2.0.AppImage'
      })
      const { dir, appImage, updates, quit } = await setupAppImage(
        '0.1.0',
        'note-plot-0.1.0.AppImage'
      )

      await updates.check()
      expect(updates.status()).toEqual({ state: 'ready', version: '0.2.0' })
      expect(server.requests).toContain('/note-plot-0.2.0.AppImage')

      quit()

      // O nome tinha a versão: o novo arquivo ganha o nome novo e o antigo some.
      const files = await readdir(dir)
      expect(files).toContain('note-plot-0.2.0.AppImage')
      expect(files).not.toContain('note-plot-0.1.0.AppImage')
      expect(sha512(await readFile(join(dir, 'note-plot-0.2.0.AppImage')))).toBe(sha512(newer))
      expect(appImage).toBe(join(dir, 'note-plot-0.1.0.AppImage'))
      // Ao fechar, o novo roda só para concluir a instalação e sair.
      expect(await readFile(join(dirForMarker, 'ran'), 'utf8')).toBe('0.2.0 exit=true\n')
    })

    it('a file name without a version is kept (the user renamed it on purpose)', async () => {
      const newer = fakeAppImage('0.2.0', '/dev/null')
      server = await startUpdateServer({
        version: '0.2.0',
        installer: newer,
        fileName: 'note-plot-0.2.0.AppImage'
      })
      const { dir, appImage, updates, quit } = await setupAppImage('0.1.0', 'NotePlot.AppImage')

      await updates.check()
      quit()

      expect(await readdir(dir)).toContain('NotePlot.AppImage')
      expect(sha512(await readFile(appImage))).toBe(sha512(newer))
    })

    it('same version published: nothing downloaded, the AppImage is untouched', async () => {
      server = await startUpdateServer({
        version: '0.1.0',
        installer: fakeAppImage('0.1.0', '/dev/null'),
        fileName: 'note-plot-0.1.0.AppImage'
      })
      const { appImage, updates, quit } = await setupAppImage('0.1.0', 'note-plot-0.1.0.AppImage')
      const before = sha512(await readFile(appImage))

      await updates.check()
      quit()

      expect(updates.status()).toEqual({ state: 'idle' })
      expect(server.requests.some((p) => p.endsWith('.AppImage'))).toBe(false)
      expect(sha512(await readFile(appImage))).toBe(before)
    })

    it('corrupted AppImage download: error, and the installed file is untouched', async () => {
      server = await startUpdateServer({
        version: '0.2.0',
        installer: fakeAppImage('0.2.0', '/dev/null'),
        sha512: sha512(Buffer.from('outro')),
        fileName: 'note-plot-0.2.0.AppImage'
      })
      const { appImage, updates, quit } = await setupAppImage('0.1.0', 'note-plot-0.1.0.AppImage')
      const before = sha512(await readFile(appImage))

      await updates.check()
      quit()

      expect(updates.status().state).toBe('error')
      expect(sha512(await readFile(appImage))).toBe(before)
    })
  }
)
