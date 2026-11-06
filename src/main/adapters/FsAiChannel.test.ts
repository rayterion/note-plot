import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { FsAiChannel } from './FsAiChannel'
import { useTempDir } from './testing'

const tempDir = useTempDir()
const aiDir = (folder: string) => join(folder, '.noteplot', 'ai')

describe('FsAiChannel', () => {
  it('has no commands while the AI folder does not exist', async () => {
    const channel = new FsAiChannel(await tempDir())
    await expect(channel.readCommands()).resolves.toBeNull()
    await expect(channel.readResult()).resolves.toBeNull()
  })

  it('reads the file the AI wrote, with its date', async () => {
    const folder = await tempDir()
    await mkdir(aiDir(folder), { recursive: true })
    await writeFile(join(aiDir(folder), 'commands.json'), '{"id":"1"}')

    const file = await new FsAiChannel(folder).readCommands()

    expect(file?.raw).toBe('{"id":"1"}')
    expect(file?.mtimeMs).toBeGreaterThan(0)
  })

  it('creates the AI folder on the first answer', async () => {
    const folder = await tempDir()
    const channel = new FsAiChannel(folder)

    await channel.writeResult('{"id":"1"}')
    await channel.writeBoard('{}')

    await expect(channel.readResult()).resolves.toBe('{"id":"1"}')
    await expect(readFile(join(aiDir(folder), 'board.json'), 'utf8')).resolves.toBe('{}')
  })

  it('the guide is the README of the folder', async () => {
    const folder = await tempDir()
    await new FsAiChannel(folder).writeGuide('# Guia')
    await expect(readFile(join(aiDir(folder), 'README.md'), 'utf8')).resolves.toBe('# Guia')
  })

  it('does not rewrite an equal guide: the folder may be synced', async () => {
    const folder = await tempDir()
    const channel = new FsAiChannel(folder)
    await channel.writeGuide('# Guia')
    const file = join(aiDir(folder), 'README.md')
    const before = (await stat(file)).mtimeMs

    await new Promise((r) => setTimeout(r, 20))
    await channel.writeGuide('# Guia')

    expect((await stat(file)).mtimeMs).toBe(before)
  })

  it('rewrites a guide from another version', async () => {
    const folder = await tempDir()
    const channel = new FsAiChannel(folder)
    await channel.writeGuide('# Velho')
    await channel.writeGuide('# Novo')
    await expect(readFile(join(aiDir(folder), 'README.md'), 'utf8')).resolves.toBe('# Novo')
  })

  it('a real disk error is not mistaken for "no commands"', async () => {
    const folder = await tempDir()
    await mkdir(join(aiDir(folder), 'commands.json'), { recursive: true })
    await vi.waitFor(() =>
      expect(new FsAiChannel(folder).readCommands()).rejects.toMatchObject({ code: 'EISDIR' })
    )
  })
})
