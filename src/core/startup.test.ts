import { describe, expect, it } from 'vitest'
import { decideStartup, rememberFolder } from './startup'
import type { LocalConfig } from './model'

const empty: LocalConfig = { lastFolder: null, recentFolders: [] }

describe('decideStartup', () => {
  it('asks for a folder on first run', async () => {
    await expect(decideStartup(empty, async () => true)).resolves.toEqual({
      kind: 'choose',
      reason: 'first-run'
    })
  })

  it('opens the last folder when it exists', async () => {
    const config = { lastFolder: '/notas', recentFolders: ['/notas'] }
    await expect(decideStartup(config, async () => true)).resolves.toEqual({
      kind: 'open',
      folder: '/notas'
    })
  })

  it('reports a missing folder instead of opening it', async () => {
    const config = { lastFolder: 'G:/notas', recentFolders: [] }
    await expect(decideStartup(config, async () => false)).resolves.toEqual({
      kind: 'choose',
      reason: 'missing',
      missingFolder: 'G:/notas'
    })
  })

  it('checks the last folder, not another one', async () => {
    const checked: string[] = []
    await decideStartup({ lastFolder: '/a', recentFolders: ['/b'] }, async (f) => {
      checked.push(f)
      return true
    })
    expect(checked).toEqual(['/a'])
  })
})

describe('rememberFolder', () => {
  it('sets the last folder and adds it to the recents', () => {
    expect(rememberFolder(empty, '/notas')).toEqual({
      lastFolder: '/notas',
      recentFolders: ['/notas']
    })
  })

  it('moves an existing recent to the front without duplicating it', () => {
    const config = { lastFolder: '/b', recentFolders: ['/b', '/a'] }
    expect(rememberFolder(config, '/a').recentFolders).toEqual(['/a', '/b'])
  })

  it('keeps at most ten recent folders', () => {
    let config = empty
    for (let i = 0; i < 15; i++) config = rememberFolder(config, `/f${i}`)
    expect(config.recentFolders).toHaveLength(10)
    expect(config.recentFolders[0]).toBe('/f14')
  })

  it('keeps every other setting of this machine (install id, phone sync)', () => {
    const phoneSync = { serverUrl: 'https://x.test', token: 't', passphrase: 'p' }
    const config = { lastFolder: null, recentFolders: [], installId: 'abc', phoneSync }

    expect(rememberFolder(config, '/notas')).toMatchObject({ installId: 'abc', phoneSync })
  })

  it('does not mutate the input', () => {
    const config = { lastFolder: null, recentFolders: ['/x'] }
    rememberFolder(config, '/y')
    expect(config).toEqual({ lastFolder: null, recentFolders: ['/x'] })
  })
})
