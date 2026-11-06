import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { FolderChange } from '../../core/ports'
import { ChokidarFolderWatcher } from './ChokidarFolderWatcher'
import { useTempDir } from './testing'

const tempDir = useTempDir()

async function watching(options: ConstructorParameters<typeof ChokidarFolderWatcher>[0] = {}) {
  const dir = await tempDir()
  await mkdir(join(dir, '.noteplot', 'notes'), { recursive: true })
  const changes: FolderChange[] = []
  const watcher = new ChokidarFolderWatcher({ debounceMs: 50, rescanMs: 0, ...options })
  const stop = watcher.watch(dir, (c) => changes.push(c))
  await new Promise((r) => setTimeout(r, 300))
  return { dir, changes, stop }
}

describe('ChokidarFolderWatcher', () => {
  it('reports a new or edited .txt as a note change', async () => {
    const { dir, changes, stop } = await watching()
    try {
      await writeFile(join(dir, 'a.txt'), 'oi')
      await vi.waitFor(() => expect(changes).toContainEqual({ kind: 'note', fileName: 'a.txt' }), {
        timeout: 3000
      })
    } finally {
      stop()
    }
  })

  it('reports changes under .noteplot as metadata changes', async () => {
    const { dir, changes, stop } = await watching()
    try {
      await writeFile(join(dir, '.noteplot', 'notes', 'N1.json'), '{}')
      await vi.waitFor(
        () => expect(changes).toContainEqual({ kind: 'meta', fileName: 'N1.json' }),
        { timeout: 3000 }
      )
    } finally {
      stop()
    }
  })

  it('reports commands from an AI, so the app answers right away', async () => {
    const { dir, changes, stop } = await watching()
    try {
      await mkdir(join(dir, '.noteplot', 'ai'), { recursive: true })
      await new Promise((r) => setTimeout(r, 300))
      await writeFile(join(dir, '.noteplot', 'ai', 'commands.json'), '{}')
      await vi.waitFor(() => expect(changes).toContainEqual({ kind: 'ai' }), { timeout: 3000 })
    } finally {
      stop()
    }
  })

  it("ignores the app's own AI files: answering must not wake it up again", async () => {
    const { dir, changes, stop } = await watching()
    try {
      await mkdir(join(dir, '.noteplot', 'ai'), { recursive: true })
      await new Promise((r) => setTimeout(r, 300))
      await writeFile(join(dir, '.noteplot', 'ai', 'result.json'), '{}')
      await writeFile(join(dir, '.noteplot', 'ai', 'board.json'), '{}')
      await writeFile(join(dir, '.noteplot', 'notes', 'N1.json'), '{}')
      await vi.waitFor(() => expect(changes.length).toBeGreaterThan(0), { timeout: 3000 })
      expect(changes).toEqual([{ kind: 'meta', fileName: 'N1.json' }])
    } finally {
      stop()
    }
  })

  it('sees reviews written by the other machine (three levels deep)', async () => {
    const { dir, changes, stop } = await watching()
    try {
      await mkdir(join(dir, '.noteplot', 'reviews', 'N1'), { recursive: true })
      await new Promise((r) => setTimeout(r, 300))
      await writeFile(join(dir, '.noteplot', 'reviews', 'N1', 'R1.json'), '{}')
      await vi.waitFor(
        () => expect(changes).toContainEqual({ kind: 'meta', fileName: 'R1.json' }),
        {
          timeout: 3000
        }
      )
    } finally {
      stop()
    }
  })

  it('ignores the temporary files of atomic writes and unrelated files', async () => {
    const { dir, changes, stop } = await watching()
    try {
      await writeFile(join(dir, '.a.txt.tmp-1234'), 'x')
      await writeFile(join(dir, 'foto.png'), 'x')
      await new Promise((r) => setTimeout(r, 600))
      expect(changes).toEqual([])
    } finally {
      stop()
    }
  })

  it('coalesces a burst of changes', async () => {
    const { dir, changes, stop } = await watching({ debounceMs: 200 })
    try {
      for (let i = 0; i < 5; i++) await writeFile(join(dir, `n${i}.txt`), 'x')
      await vi.waitFor(() => expect(changes.length).toBeGreaterThan(0), { timeout: 3000 })
      await new Promise((r) => setTimeout(r, 400))
      expect(changes.length).toBeLessThan(5)
    } finally {
      stop()
    }
  })

  it('emits periodic rescans', async () => {
    const { changes, stop } = await watching({ rescanMs: 100 })
    try {
      await vi.waitFor(() => expect(changes).toContainEqual({ kind: 'rescan' }), { timeout: 2000 })
    } finally {
      stop()
    }
  })

  it('works in polling mode', async () => {
    const { dir, changes, stop } = await watching({ usePolling: () => true, pollIntervalMs: 50 })
    try {
      await writeFile(join(dir, 'p.txt'), 'oi')
      await vi.waitFor(() => expect(changes).toContainEqual({ kind: 'note', fileName: 'p.txt' }), {
        timeout: 3000
      })
    } finally {
      stop()
    }
  })

  it('stops reporting after unsubscribe', async () => {
    const { dir, changes, stop } = await watching({ rescanMs: 50 })
    stop()
    changes.length = 0
    await writeFile(join(dir, 'b.txt'), 'x')
    await new Promise((r) => setTimeout(r, 400))
    expect(changes).toEqual([])
  })
})
