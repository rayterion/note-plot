import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FsNoteRepository } from './FsNoteRepository'
import { useTempDir } from './testing'

const tempDir = useTempDir()

describe('FsNoteRepository', () => {
  it('lists only top-level .txt files', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a.txt'), 'A')
    await writeFile(join(dir, 'imagem.png'), 'x')
    await mkdir(join(dir, '.noteplot'))
    await writeFile(join(dir, '.noteplot', 'b.txt'), 'oculto')
    await mkdir(join(dir, 'sub.txt'))

    const notes = await new FsNoteRepository(dir).list()

    expect(notes).toEqual([{ fileName: 'a.txt', text: 'A' }])
  })

  it('ignores hidden temporary files', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, '.a.txt.tmp-123.txt'), 'x')

    expect(await new FsNoteRepository(dir).list()).toEqual([])
  })

  it('reads the raw text, leaving normalization to the core', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a.txt'), 'linha\r\noutra')

    const [note] = await new FsNoteRepository(dir).list()

    expect(note?.text).toBe('linha\r\noutra')
  })

  it('writes and removes files', async () => {
    const dir = await tempDir()
    const repo = new FsNoteRepository(dir)

    await repo.write({ fileName: 'n.txt', text: 'oi\n' })
    expect(await readFile(join(dir, 'n.txt'), 'utf8')).toBe('oi\n')

    await repo.remove('n.txt')
    expect(await readdir(dir)).toEqual([])
  })

  it('removing a missing file is not an error', async () => {
    const dir = await tempDir()
    await expect(new FsNoteRepository(dir).remove('nada.txt')).resolves.toBeUndefined()
  })

  it('refuses file names that escape the folder', async () => {
    const dir = await tempDir()
    const repo = new FsNoteRepository(dir)
    await expect(repo.write({ fileName: '../fora.txt', text: 'x' })).rejects.toThrow()
    await expect(repo.remove('../fora.txt')).rejects.toThrow()
  })
})
