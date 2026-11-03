import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { TrashEntry } from '../../core/ports'
import { FsTrash } from './FsTrash'
import { FsNoteRepository } from './FsNoteRepository'
import { useTempDir } from './testing'

const tempDir = useTempDir()

const noteEntry: TrashEntry = {
  id: 'T1',
  deletedAt: '2026-11-03T10:00:00.000Z',
  kind: 'note',
  note: {
    id: 'N1',
    fileName: 'N1-prompt.txt',
    title: 'Prompt',
    position: { x: 0, y: 0 },
    categoryId: null,
    tags: [],
    createdAt: '',
    updatedAt: ''
  },
  links: []
}

describe('FsTrash', () => {
  it('keeps the deleted text under its original name, readable outside the app', async () => {
    const dir = await tempDir()
    await new FsTrash(dir).put(noteEntry, 'conteúdo do prompt')

    const folder = join(dir, '.noteplot', 'trash', 'T1')
    expect((await readdir(folder)).sort()).toEqual(['N1-prompt.txt', 'entry.json'])
    expect(await readFile(join(folder, 'N1-prompt.txt'), 'utf8')).toBe('conteúdo do prompt')
  })

  it('gets the entry and its content back', async () => {
    const dir = await tempDir()
    const trash = new FsTrash(dir)
    await trash.put(noteEntry, 'conteúdo')

    expect(await trash.get('T1')).toEqual({ entry: noteEntry, content: 'conteúdo' })
  })

  it('a category entry has no content', async () => {
    const dir = await tempDir()
    const trash = new FsTrash(dir)
    const entry: TrashEntry = {
      id: 'T2',
      deletedAt: '',
      kind: 'block',
      block: { id: 'B1', name: 'Casa', position: { x: 0, y: 0 }, color: '#000' },
      noteIds: ['N1']
    }
    await trash.put(entry)

    expect(await trash.get('T2')).toEqual({ entry, content: null })
  })

  it('removes an entry after restoring; unknown ids give null', async () => {
    const dir = await tempDir()
    const trash = new FsTrash(dir)
    await trash.put(noteEntry, 'x')

    await trash.remove('T1')

    expect(await trash.get('T1')).toBeNull()
    expect(await readdir(join(dir, '.noteplot', 'trash'))).toEqual([])
  })

  it('the trash never shows up as notes of the folder', async () => {
    const dir = await tempDir()
    await new FsTrash(dir).put(noteEntry, 'x')
    expect(await new FsNoteRepository(dir).stats()).toEqual([])
  })

  it('refuses unsafe ids', async () => {
    const dir = await tempDir()
    await expect(new FsTrash(dir).put({ ...noteEntry, id: '../x' }, 'x')).rejects.toThrow()
  })
})
