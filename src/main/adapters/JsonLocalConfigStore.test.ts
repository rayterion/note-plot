import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JsonLocalConfigStore } from './JsonLocalConfigStore'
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
