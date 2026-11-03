import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FsNoteRepository } from './FsNoteRepository'
import { useTempDir } from './testing'

const tempDir = useTempDir()

describe('FsNoteRepository', () => {
  const list = async (repo: FsNoteRepository) =>
    Promise.all(
      (await repo.stats()).map(async (s) => ({
        fileName: s.fileName,
        text: await repo.read(s.fileName)
      }))
    )

  it('lists only top-level .txt files', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a.txt'), 'A')
    await writeFile(join(dir, 'imagem.png'), 'x')
    await mkdir(join(dir, '.noteplot'))
    await writeFile(join(dir, '.noteplot', 'b.txt'), 'oculto')
    await mkdir(join(dir, 'sub.txt'))

    const notes = await list(new FsNoteRepository(dir))

    expect(notes).toEqual([{ fileName: 'a.txt', text: 'A' }])
  })

  it('ignores hidden temporary files', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, '.a.txt.tmp-123.txt'), 'x')

    expect(await list(new FsNoteRepository(dir))).toEqual([])
  })

  it('reads the raw text, leaving normalization to the core', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a.txt'), 'linha\r\noutra')

    const [note] = await list(new FsNoteRepository(dir))

    expect(note?.text).toBe('linha\r\noutra')
  })

  it('stats report size and modification time without reading the content', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a.txt'), 'olá')

    const [stat] = await new FsNoteRepository(dir).stats()

    expect(stat).toMatchObject({ fileName: 'a.txt', size: 4 })
    expect(stat!.mtimeMs).toBeGreaterThan(0)
  })

  it('stats change when the file is rewritten', async () => {
    const dir = await tempDir()
    const repo = new FsNoteRepository(dir)
    await writeFile(join(dir, 'a.txt'), 'curto')
    const [before] = await repo.stats()

    await writeFile(join(dir, 'a.txt'), 'bem mais comprido')
    const [after] = await repo.stats()

    expect(after!.size).not.toBe(before!.size)
  })

  it('reading a missing file gives null', async () => {
    const dir = await tempDir()
    await expect(new FsNoteRepository(dir).read('nada.txt')).resolves.toBeNull()
  })

  it('refuses to read a file name that escapes the folder', async () => {
    const dir = await tempDir()
    await expect(new FsNoteRepository(dir).read('../fora.txt')).rejects.toThrow()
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
