import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JsonLocalConfigStore, ensureInstallId } from './JsonLocalConfigStore'
import { folderExists } from './folderExists'
import { useTempDir } from './testing'

const tempDir = useTempDir()
const defaults = { lastFolder: null, recentFolders: [] }

describe('JsonLocalConfigStore', () => {
  it('returns defaults when there is no config yet', async () => {
    const dir = await tempDir()
    expect(await new JsonLocalConfigStore(join(dir, 'config.json')).load()).toEqual(defaults)
  })

  it('saves and loads the config', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'sub', 'config.json'))
    const config = { lastFolder: 'G:/notas', recentFolders: ['G:/notas'] }

    await store.save(config)

    expect(await store.load()).toEqual(config)
    expect(JSON.parse(await readFile(join(dir, 'sub', 'config.json'), 'utf8'))).toEqual(config)
  })

  it('falls back to defaults on a corrupt file', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'config.json'), 'lixo')
    expect(await new JsonLocalConfigStore(join(dir, 'config.json')).load()).toEqual(defaults)
  })

  it('ignores fields with the wrong type', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'config.json'), JSON.stringify({ lastFolder: 3, recentFolders: 'x' }))
    expect(await new JsonLocalConfigStore(join(dir, 'config.json')).load()).toEqual(defaults)
  })
})

describe('phone sync settings', () => {
  const phoneSync = { serverUrl: 'https://sync.example.test', token: 'tok', passphrase: 'frase' }

  it('are saved and loaded with the rest of the config', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'config.json'))

    await store.save({ lastFolder: '/notas', recentFolders: ['/notas'], phoneSync })

    expect(await store.load()).toEqual({
      lastFolder: '/notas',
      recentFolders: ['/notas'],
      phoneSync
    })
  })

  it('are absent by default, and saving without them removes them', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'config.json'))
    await store.save({ lastFolder: null, recentFolders: [], phoneSync })

    await store.save({ lastFolder: null, recentFolders: [] })

    expect((await store.load()).phoneSync).toBeUndefined()
  })

  it('are ignored when incomplete or of the wrong type', async () => {
    const dir = await tempDir()
    const file = join(dir, 'config.json')
    for (const bad of [
      { serverUrl: 'https://x.test', token: 'tok' },
      { serverUrl: 1, token: 'tok', passphrase: 'f' },
      'texto',
      null
    ]) {
      await writeFile(file, JSON.stringify({ lastFolder: null, recentFolders: [], phoneSync: bad }))
      expect((await new JsonLocalConfigStore(file).load()).phoneSync).toBeUndefined()
    }
  })

  it('survive ensureInstallId (it must not wipe what it does not know)', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'config.json'))
    await store.save({ lastFolder: null, recentFolders: [], phoneSync })

    await ensureInstallId(store)

    expect((await store.load()).phoneSync).toEqual(phoneSync)
  })
})

describe('installId', () => {
  it('is created once per machine and kept', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'config.json'))

    const first = await ensureInstallId(store)
    const second = await ensureInstallId(store)

    expect(first).toMatch(/^[a-z0-9-]{8,}$/)
    expect(second).toBe(first)
    expect((await store.load()).installId).toBe(first)
  })

  it('keeps the folder settings when created', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'config.json'))
    await store.save({ lastFolder: '/notas', recentFolders: ['/notas'] })

    await ensureInstallId(store)

    expect(await store.load()).toMatchObject({ lastFolder: '/notas', recentFolders: ['/notas'] })
  })
})

describe('folderExists', () => {
  it('is true for a folder, false for a file or missing path', async () => {
    const dir = await tempDir()
    await mkdir(join(dir, 'pasta'))
    await writeFile(join(dir, 'arquivo'), '')

    expect(await folderExists(join(dir, 'pasta'))).toBe(true)
    expect(await folderExists(join(dir, 'arquivo'))).toBe(false)
    expect(await folderExists(join(dir, 'nada'))).toBe(false)
  })
})

describe('theme', () => {
  it('is saved and loaded with the rest of the config', async () => {
    const dir = await tempDir()
    const store = new JsonLocalConfigStore(join(dir, 'config.json'))
    await store.save({ ...defaults, theme: 'dark' })
    expect(await store.load()).toEqual({ ...defaults, theme: 'dark' })
  })

  it('an unknown value is dropped, keeping the other fields', async () => {
    const dir = await tempDir()
    await writeFile(
      join(dir, 'config.json'),
      JSON.stringify({ lastFolder: '/notas', recentFolders: ['/notas'], theme: 'neon' })
    )
    expect(await new JsonLocalConfigStore(join(dir, 'config.json')).load()).toEqual({
      lastFolder: '/notas',
      recentFolders: ['/notas']
    })
  })
})
