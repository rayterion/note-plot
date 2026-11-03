import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Review } from '../../core/model'
import { fsStudy } from './FsStudyRepository'
import { useTempDir } from './testing'

const tempDir = useTempDir()

const review = (id: string, noteId = 'N1'): Review => ({
  id,
  noteId,
  at: '2026-11-03T10:00:00.000Z',
  rating: 3,
  durationMs: 1200,
  contentHash: 'abc',
  installId: 'pc1'
})

describe('fsStudy — reviews', () => {
  it('stores one file per review under reviews/<noteId>/', async () => {
    const dir = await tempDir()
    const study = fsStudy(dir)

    await study.reviews.add(review('R1'))
    await study.reviews.add(review('R2'))
    await study.reviews.add(review('R3', 'N2'))

    expect((await readdir(join(dir, '.noteplot', 'reviews', 'N1'))).sort()).toEqual([
      'R1.json',
      'R2.json'
    ])
    expect(
      JSON.parse(await readFile(join(dir, '.noteplot', 'reviews', 'N2', 'R3.json'), 'utf8'))
    ).toEqual(review('R3', 'N2'))
  })

  it('lists every review of every note', async () => {
    const dir = await tempDir()
    const study = fsStudy(dir)
    await study.reviews.add(review('R1'))
    await study.reviews.add(review('R2', 'N2'))

    expect((await study.reviews.list()).map((r) => r.id).sort()).toEqual(['R1', 'R2'])
  })

  it('no history yet is an empty list', async () => {
    expect(await fsStudy(await tempDir()).reviews.list()).toEqual([])
  })

  it('skips corrupt files without deleting them', async () => {
    const dir = await tempDir()
    const onInvalid = vi.fn()
    const study = fsStudy(dir, onInvalid)
    await study.reviews.add(review('R1'))
    await writeFile(join(dir, '.noteplot', 'reviews', 'N1', 'ruim.json'), '{ lixo')

    expect((await study.reviews.list()).map((r) => r.id)).toEqual(['R1'])
    expect(onInvalid).toHaveBeenCalledOnce()
    expect(await readdir(join(dir, '.noteplot', 'reviews', 'N1'))).toContain('ruim.json')
  })

  it('removes only the given review (undo)', async () => {
    const dir = await tempDir()
    const study = fsStudy(dir)
    await study.reviews.add(review('R1'))
    await study.reviews.add(review('R2'))

    await study.reviews.remove(review('R1'))

    expect((await study.reviews.list()).map((r) => r.id)).toEqual(['R2'])
  })

  it('refuses unsafe ids', async () => {
    const study = fsStudy(await tempDir())
    await expect(study.reviews.add(review('../x'))).rejects.toThrow()
    await expect(study.reviews.add(review('R1', '../fora'))).rejects.toThrow()
  })
})

describe('fsStudy — cards and settings', () => {
  it('cards live in .noteplot/study/<noteId>.json', async () => {
    const dir = await tempDir()
    const study = fsStudy(dir)

    await study.cards.write({
      id: 'N1',
      addedAt: '2026-11-03T10:00:00.000Z',
      suspended: false,
      buriedUntil: null
    })

    expect(await readdir(join(dir, '.noteplot', 'study'))).toEqual(['N1.json'])
    expect(await study.cards.list()).toHaveLength(1)
  })

  it('settings: none yet, then saved in .noteplot/settings/study.json', async () => {
    const dir = await tempDir()
    const study = fsStudy(dir)
    expect(await study.settings.load()).toBeNull()

    await study.settings.save({
      retention: 0.85,
      dayStartHour: 5,
      newPerDay: null,
      reviewsPerDay: 100
    })

    expect(await study.settings.load()).toEqual({
      retention: 0.85,
      dayStartHour: 5,
      newPerDay: null,
      reviewsPerDay: 100
    })
    expect(await readdir(join(dir, '.noteplot', 'settings'))).toEqual(['study.json'])
  })

  it('corrupt settings read as none (defaults), keeping the file', async () => {
    const dir = await tempDir()
    await mkdir(join(dir, '.noteplot', 'settings'), { recursive: true })
    await writeFile(join(dir, '.noteplot', 'settings', 'study.json'), 'lixo')
    expect(await fsStudy(dir).settings.load()).toBeNull()
  })
})
