import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFileAtomic } from './atomicWrite'
import { useTempDir } from './testing'

const tempDir = useTempDir()

describe('writeFileAtomic', () => {
  it('writes the content', async () => {
    const dir = await tempDir()
    await writeFileAtomic(join(dir, 'a.txt'), 'olá')
    expect(await readFile(join(dir, 'a.txt'), 'utf8')).toBe('olá')
  })

  it('replaces an existing file', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, 'a.txt'), 'velho')
    await writeFileAtomic(join(dir, 'a.txt'), 'novo')
    expect(await readFile(join(dir, 'a.txt'), 'utf8')).toBe('novo')
  })

  it('leaves no temporary files behind', async () => {
    const dir = await tempDir()
    await writeFileAtomic(join(dir, 'a.txt'), 'x')
    expect(await readdir(dir)).toEqual(['a.txt'])
  })

  it('creates missing parent folders', async () => {
    const dir = await tempDir()
    await writeFileAtomic(join(dir, 'x', 'y', 'a.json'), '{}')
    expect(await readFile(join(dir, 'x', 'y', 'a.json'), 'utf8')).toBe('{}')
  })

  it('writes UTF-8 without BOM', async () => {
    const dir = await tempDir()
    await writeFileAtomic(join(dir, 'a.txt'), 'é')
    const bytes = await readFile(join(dir, 'a.txt'))
    expect([...bytes]).toEqual([0xc3, 0xa9])
  })
})
