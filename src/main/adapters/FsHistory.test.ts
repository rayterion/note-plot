import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FsHistory } from './FsHistory'
import { FsNoteRepository } from './FsNoteRepository'
import { useTempDir } from './testing'

const tempDir = useTempDir()
const at = (iso: string) => new Date(iso)

describe('FsHistory', () => {
  it('keeps each version as plain text, readable outside the app', async () => {
    const dir = await tempDir()
    const version = await new FsHistory(dir).add('N1', at('2026-11-10T10:00:00.000Z'), 'olá\nmundo')

    const folder = join(dir, '.noteplot', 'history', 'N1')
    expect(await readdir(folder)).toEqual([`${version.id}.txt`])
    expect(await readFile(join(folder, `${version.id}.txt`), 'utf8')).toBe('olá\nmundo')
    expect(version.savedAt).toBe('2026-11-10T10:00:00.000Z')
  })

  it('lists the newest first and reads each one back', async () => {
    const history = new FsHistory(await tempDir())
    const old = await history.add('N1', at('2026-11-09T10:00:00.000Z'), 'antiga')
    const recent = await history.add('N1', at('2026-11-10T10:00:00.000Z'), 'recente')

    expect(await history.list('N1')).toEqual([recent, old])
    expect(await history.read('N1', old.id)).toBe('antiga')
  })

  it('keeps the versions of each note apart', async () => {
    const history = new FsHistory(await tempDir())
    await history.add('N1', at('2026-11-10T10:00:00.000Z'), 'da um')
    await history.add('N2', at('2026-11-10T10:00:00.000Z'), 'da dois')

    expect(await history.list('N1')).toHaveLength(1)
    expect(await history.read('N2', (await history.list('N2'))[0]!.id)).toBe('da dois')
  })

  it('a note without history has an empty list, and a missing version reads as null', async () => {
    const history = new FsHistory(await tempDir())
    expect(await history.list('N1')).toEqual([])
    expect(await history.read('N1', '2026-11-10T10-00-00-000Z_abc')).toBeNull()
  })

  it('ignores stray and temporary files in the folder', async () => {
    const dir = await tempDir()
    const history = new FsHistory(dir)
    const version = await history.add('N1', at('2026-11-10T10:00:00.000Z'), 'texto')
    const folder = join(dir, '.noteplot', 'history', 'N1')
    await writeFile(join(folder, 'anotacao.txt'), 'x')
    await writeFile(join(folder, `.${version.id}.txt.tmp-1234`), 'x')
    await mkdir(join(folder, 'sub'))

    expect(await history.list('N1')).toEqual([version])
  })

  it('removes one version, or the whole history of a note', async () => {
    const history = new FsHistory(await tempDir())
    const a = await history.add('N1', at('2026-11-09T10:00:00.000Z'), 'a')
    const b = await history.add('N1', at('2026-11-10T10:00:00.000Z'), 'b')

    await history.remove('N1', a.id)
    expect(await history.list('N1')).toEqual([b])

    await history.removeAll('N1')
    expect(await history.list('N1')).toEqual([])
    await history.removeAll('N1') // de novo: não falha
  })

  it('saving the same text at the same instant twice keeps a single file', async () => {
    const dir = await tempDir()
    const history = new FsHistory(dir)
    const when = at('2026-11-10T10:00:00.000Z')
    await history.add('N1', when, 'igual')
    await history.add('N1', when, 'igual')

    expect(await history.list('N1')).toHaveLength(1)
  })

  it('refuses ids that would leave the history folder', async () => {
    const history = new FsHistory(await tempDir())
    await expect(history.list('../fora')).rejects.toThrow(/inválido/i)
    await expect(history.read('N1', '../../segredo')).rejects.toThrow(/inválida/i)
    await expect(history.remove('N1', '..')).rejects.toThrow(/inválida/i)
    await expect(history.removeAll('a/b')).rejects.toThrow(/inválido/i)
  })

  it('history files never show up as notes of the folder', async () => {
    const dir = await tempDir()
    await new FsHistory(dir).add('N1', at('2026-11-10T10:00:00.000Z'), 'texto')

    expect(await new FsNoteRepository(dir).stats()).toEqual([])
  })
})
