import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { isBlock } from '../../core/guards'
import type { Block } from '../../core/model'
import { FsEntityRepository, fsMetadata } from './FsEntityRepository'
import { useTempDir } from './testing'

const tempDir = useTempDir()
const block: Block = { id: 'B1', name: 'Casa', position: { x: 1, y: 2 }, color: '#fc0' }

describe('FsEntityRepository', () => {
  it('returns nothing when the folder does not exist yet', async () => {
    const dir = await tempDir()
    expect(await new FsEntityRepository(join(dir, 'nada'), isBlock).list()).toEqual([])
  })

  it('writes one JSON file per entity and reads it back', async () => {
    const dir = await tempDir()
    const repo = new FsEntityRepository(join(dir, 'blocks'), isBlock)

    await repo.write(block)

    expect(await readdir(join(dir, 'blocks'))).toEqual(['B1.json'])
    expect(JSON.parse(await readFile(join(dir, 'blocks', 'B1.json'), 'utf8'))).toEqual(block)
    expect(await repo.list()).toEqual([block])
  })

  it('skips corrupt or invalid files without deleting them', async () => {
    const dir = await tempDir()
    const blocks = join(dir, 'blocks')
    await mkdir(blocks)
    await writeFile(join(blocks, 'ruim.json'), '{ nao e json')
    await writeFile(join(blocks, 'errado.json'), JSON.stringify({ id: 'x' }))
    const onInvalid = vi.fn()
    const repo = new FsEntityRepository(blocks, isBlock, onInvalid)
    await repo.write(block)

    expect(await repo.list()).toEqual([block])
    expect(onInvalid).toHaveBeenCalledTimes(2)
    expect((await readdir(blocks)).sort()).toEqual(['B1.json', 'errado.json', 'ruim.json'])
  })

  it('removes an entity', async () => {
    const dir = await tempDir()
    const repo = new FsEntityRepository(join(dir, 'blocks'), isBlock)
    await repo.write(block)

    await repo.remove('B1')

    expect(await repo.list()).toEqual([])
  })

  it('refuses ids that are not safe as file names', async () => {
    const dir = await tempDir()
    const repo = new FsEntityRepository(join(dir, 'blocks'), isBlock)
    await expect(repo.write({ ...block, id: '../x' })).rejects.toThrow()
  })
})

describe('fsMetadata', () => {
  it('keeps notes, blocks and links under .noteplot/', async () => {
    const dir = await tempDir()
    const meta = fsMetadata(dir)

    await meta.blocks.write(block)
    await meta.links.write({ id: 'L1', fromNoteId: 'a', toNoteId: 'b' })

    expect((await readdir(join(dir, '.noteplot'))).sort()).toEqual(['blocks', 'links'])
    expect(meta.trash).toBeDefined()
  })

  it('keeps areas in their own folder and skips invalid ones', async () => {
    const dir = await tempDir()
    const meta = fsMetadata(dir)
    const area = { id: 'A1', name: 'Bio', rect: { x: 0, y: 0, w: 400, h: 300 }, color: '#7fb4ec' }

    await meta.areas.write(area)
    await writeFile(join(dir, '.noteplot', 'areas', 'bad.json'), '{"id":"bad"}')

    expect(await readdir(join(dir, '.noteplot'))).toEqual(['areas'])
    expect(await meta.areas.list()).toEqual([area])
  })
})
