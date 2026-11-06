import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AI_BATCH_BUDGET_MS,
  AI_LEASE_MS,
  AI_MIN_NOTIFY_MS,
  AI_PARTIAL_MS,
  AI_STALE_MS,
  createAiBridge
} from './aiBridge'
import type { AiBridge, AiOps, AiStatus } from './aiBridge'
import { MemoryAiChannel } from './testing/memory'

const START = Date.parse('2026-11-06T12:00:00.000Z')

function fakeOps(): AiOps & { calls: unknown[][] } {
  let seq = 0
  const calls: unknown[][] = []
  const record =
    (name: string, value: (...args: never[]) => unknown = () => ({ id: 'X' })) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args])
      return value(...(args as never[]))
    }
  const ops = {
    calls,
    createNote: record('createNote', () => ({ id: `N${++seq}`, fileName: `N${seq}-a.txt` })),
    saveNote: record('saveNote', () => ({ ok: true, note: { id: 'N1', hash: 'h2' } })),
    setNoteTitle: record('setNoteTitle', () => ({ id: 'N1', fileName: 'N1-b.txt' })),
    moveNote: record('moveNote'),
    setNoteStyle: record('setNoteStyle'),
    setNoteHighlights: record('setNoteHighlights', () => [{ id: 'N1' }]),
    addNoteCategory: record('addNoteCategory'),
    removeNoteCategory: record('removeNoteCategory'),
    moveNoteCategory: record('moveNoteCategory'),
    setNoteSpace: record('setNoteSpace'),
    deleteNote: record('deleteNote', () => ({ trashId: 'T1' })),
    restoreFromTrash: record('restoreFromTrash', () => ({})),
    createBlock: record('createBlock', () => ({ id: `B${++seq}` })),
    updateBlock: record('updateBlock'),
    moveBlock: record('moveBlock'),
    deleteBlock: record('deleteBlock', () => ({ trashId: 'T2' })),
    arrangeBlock: record('arrangeBlock', () => ({ notes: [{}] })),
    arrangeAll: record('arrangeAll', () => ({ notes: [{}, {}] })),
    createLink: record('createLink', () => ({ id: 'L1' })),
    removeLink: record('removeLink'),
    search: record('search', () => ({
      total: 1,
      warnings: [],
      results: [{ noteId: 'N1', title: 'Oi', snippet: 'oi', categoryName: null, score: 2 }]
    })),
    suspendCard: record('suspendCard'),
    buryCard: record('buryCard'),
    setStudySettings: record('setStudySettings', () => ({ settings: { retention: 0.8 } }))
  }
  return ops as unknown as AiOps & { calls: unknown[][] }
}

describe('createAiBridge', () => {
  let channel: MemoryAiChannel
  let ops: ReturnType<typeof fakeOps>
  let clock: number
  let statuses: AiStatus[]
  let boardChanges: number
  let bridge: AiBridge

  /** A IA grava o arquivo de comandos; o app acorda pelo vigia da pasta. */
  async function send(id: string, list: unknown[]) {
    channel.putCommands(JSON.stringify({ id, ops: list }), clock)
    await bridge.poll()
    return channel.result()
  }

  const begin = { op: 'begin', agent: 'Claude', task: 'Organizar receitas' }

  beforeEach(() => {
    channel = new MemoryAiChannel()
    ops = fakeOps()
    clock = START
    statuses = []
    boardChanges = 0
    bridge = createAiBridge({
      channel,
      ops,
      view: async () => ({
        notes: [
          {
            id: 'N1',
            title: 'Oi',
            fileName: 'N1-oi.txt',
            space: 'notes',
            categoryIds: [],
            position: { x: 0, y: 0 },
            color: null,
            icon: null,
            highlightDate: null,
            tags: [],
            createdAt: 'c',
            updatedAt: 'u',
            words: 1,
            hash: 'h1'
          }
        ],
        blocks: [],
        links: [],
        trash: [],
        today: '2026-11-06'
      }),
      now: () => new Date(clock),
      onStatus: (s) => statuses.push(s),
      onBoardChanged: () => boardChanges++
    })
  })

  describe('entering and leaving AI mode', () => {
    it('begin turns AI mode on, answers the AI and maps the board', async () => {
      const result = await send('1', [begin])

      expect(bridge.status()).toMatchObject({
        state: 'active',
        agent: 'Claude',
        task: 'Organizar receitas',
        actions: 0
      })
      expect(statuses.at(-1)).toEqual(bridge.status())
      expect(result).toMatchObject({ id: '1', ok: true, aiMode: 'on' })
      expect(channel.board()).toMatchObject({ today: '2026-11-06' })
      expect((channel.board()!['notes'] as { id: string }[])[0]!.id).toBe('N1')
    })

    it('end turns it off and reports what happened', async () => {
      await send('1', [begin])
      await send('2', [{ op: 'moveNote', id: 'N1', position: { x: 1, y: 2 } }])
      const result = await send('3', [{ op: 'end', summary: 'Pronto' }])

      expect(result).toMatchObject({ ok: true, aiMode: 'off' })
      expect(bridge.status()).toEqual({
        state: 'idle',
        last: { agent: 'Claude', summary: 'Pronto', actions: 1, reason: 'finished' }
      })
    })

    it('begin needs the name of the AI', async () => {
      const result = await send('1', [{ op: 'begin' }])
      expect(result).toMatchObject({ ok: false })
      expect(bridge.status().state).toBe('idle')
    })

    it('a second begin only updates the task, keeping the count', async () => {
      await send('1', [begin])
      await send('2', [{ op: 'deleteNote', id: 'N1' }])
      await send('3', [{ op: 'begin', agent: 'Claude', task: 'Outra coisa' }])
      expect(bridge.status()).toMatchObject({ task: 'Outra coisa', actions: 1 })
    })

    it('runs begin, work and end in one batch, in that order for the window', async () => {
      const seen: string[] = []
      const quick = createAiBridge({
        channel,
        ops,
        view: async () => ({ notes: [], blocks: [], links: [], trash: [], today: 'x' }),
        now: () => new Date(clock),
        onStatus: (s) => seen.push(s.state),
        onBoardChanged: () => seen.push('board')
      })
      channel.putCommands(
        JSON.stringify({
          id: '1',
          ops: [begin, { op: 'deleteNote', id: 'N1' }, { op: 'end' }]
        }),
        clock
      )
      await quick.poll()
      expect(seen.filter((x, i) => x !== seen[i - 1])).toEqual([
        'active',
        'board',
        'active',
        'idle'
      ])
    })

    it('truncates long names and tasks shown in the interface', async () => {
      await send('1', [{ op: 'begin', agent: 'A'.repeat(500), task: 'B'.repeat(900) }])
      const s = bridge.status()
      if (s.state !== 'active') throw new Error('deveria estar ativo')
      expect(s.agent.length).toBeLessThanOrEqual(40)
      expect(s.task.length).toBeLessThanOrEqual(120)
    })
  })

  describe('commands need AI mode', () => {
    it('rejects work without begin and touches nothing', async () => {
      const result = await send('1', [{ op: 'deleteNote', id: 'N1' }])

      expect(result).toMatchObject({ id: '1', ok: false, aiMode: 'off' })
      expect(String(result!['error'])).toMatch(/begin/)
      expect(ops.calls).toEqual([])
    })

    it('after the user stops it, tells the AI not to go on', async () => {
      await send('1', [begin])
      bridge.stop()
      const result = await send('2', [{ op: 'deleteNote', id: 'N1' }])

      expect(ops.calls).toEqual([])
      expect(String(result!['error'])).toMatch(/user stopped/i)
    })

    it('the user stopping is told to the window as "stopped"', async () => {
      await send('1', [begin])
      bridge.stop()
      expect(bridge.status()).toMatchObject({ last: { reason: 'stopped' } })
    })

    it('a new begin after the stop is accepted (the user asked again)', async () => {
      await send('1', [begin])
      bridge.stop()
      await send('2', [begin])
      expect(bridge.status().state).toBe('active')
    })
  })

  describe('batches', () => {
    beforeEach(() => send('0', [begin]))

    it('answers each operation in order and counts the actions', async () => {
      const result = await send('1', [
        { op: 'createBlock', ref: 'b', name: 'Receitas' },
        { op: 'createNote', ref: 'n', title: 'Bolo', text: 'Farinha', blocks: ['b'] },
        { op: 'link', from: 'n', to: 'N1' }
      ])

      expect(result).toMatchObject({
        ok: true,
        results: [
          { op: 'createBlock', ok: true, ref: 'b', id: 'B1' },
          { op: 'createNote', ok: true, ref: 'n', id: 'N2', fileName: 'N2-a.txt' },
          { op: 'link', ok: true, id: 'L1' }
        ]
      })
      expect(bridge.status()).toMatchObject({ actions: 3 })
    })

    it('a ref stands for the new id in later operations, also in later batches', async () => {
      await send('1', [{ op: 'createBlock', ref: 'b', name: 'Receitas' }])
      await send('2', [
        { op: 'createNote', ref: 'n', title: 'Bolo', text: '', blocks: ['b'] },
        { op: 'addToBlock', id: 'n', blockId: 'b' }
      ])

      expect(ops.calls).toContainEqual([
        'createNote',
        { title: 'Bolo', text: '', categoryIds: ['B1'], space: undefined, position: undefined }
      ])
      expect(ops.calls).toContainEqual(['addNoteCategory', 'N2', 'B1'])
    })

    it('createNote also sets color, icon and highlight', async () => {
      await send('1', [
        {
          op: 'createNote',
          title: 'Conta',
          text: '',
          color: 'azul',
          icon: 'dinheiro',
          highlightDate: '2026-12-01'
        }
      ])
      expect(ops.calls).toContainEqual(['setNoteStyle', 'N1', { color: 'azul', icon: 'dinheiro' }])
      expect(ops.calls).toContainEqual(['setNoteHighlights', [{ id: 'N1', date: '2026-12-01' }]])
    })

    it('rejects a bad color before creating anything', async () => {
      const result = await send('1', [{ op: 'createNote', title: 'x', text: '', color: 'magenta' }])
      expect(result).toMatchObject({ ok: false })
      expect(ops.calls.map((c) => c[0])).not.toContain('createNote')
    })

    it('stops at the first failure and says how much was skipped', async () => {
      const result = await send('1', [
        { op: 'moveNote', id: 'N1', position: { x: 1, y: 1 } },
        { op: 'moveNote', id: 'N1' },
        { op: 'deleteNote', id: 'N1' }
      ])

      expect(result).toMatchObject({ ok: false, skipped: 1 })
      expect(result!['results']).toHaveLength(2)
      expect(ops.calls.map((c) => c[0])).not.toContain('deleteNote')
    })

    it('reports errors from the app in the failing operation', async () => {
      ops.deleteNote = async () => {
        throw new Error('Nota não encontrada: N9')
      }
      const result = await send('1', [{ op: 'deleteNote', id: 'N9' }])
      expect(result).toMatchObject({
        ok: false,
        error: 'Nota não encontrada: N9',
        results: [{ op: 'deleteNote', ok: false, error: 'Nota não encontrada: N9' }]
      })
    })

    it('rejects an unknown operation, naming the valid ones', async () => {
      const result = await send('1', [{ op: 'emptyTrash' }])
      expect(String(result!['error'])).toMatch(/unknown operation.*createNote/is)
    })

    it('setText reports a conflict instead of overwriting', async () => {
      ops.saveNote = async () =>
        ({ ok: false, reason: 'conflict', disk: { text: 'novo', hash: 'h9' } }) as never
      const result = await send('1', [{ op: 'setText', id: 'N1', text: 'x', baseHash: 'h1' }])
      expect(result).toMatchObject({ ok: false })
      expect(String(result!['error'])).toMatch(/changed.*h9/i)
    })

    it('search answers in the result and is not an action', async () => {
      const result = await send('1', [{ op: 'search', query: 'cat:casa' }])

      expect(result).toMatchObject({
        results: [{ ok: true, total: 1, results: [{ noteId: 'N1', title: 'Oi', snippet: 'oi' }] }]
      })
      expect(bridge.status()).toMatchObject({ actions: 0 })
      expect(boardChanges).toBe(0)
    })

    it('tells the window the board changed after a batch that changed it', async () => {
      await send('1', [{ op: 'deleteNote', id: 'N1' }])
      expect(boardChanges).toBe(1)
    })

    it('rewrites the map of the board after every batch', async () => {
      channel.boardJson = null
      await send('1', [{ op: 'deleteNote', id: 'N1' }])
      expect(channel.board()).not.toBeNull()
    })

    it('needs a list of operations', async () => {
      channel.putCommands(JSON.stringify({ id: '1' }), clock)
      await bridge.poll()
      expect(channel.result()).toMatchObject({ id: '1', ok: false })
    })
  })

  describe('reading the command file', () => {
    it('runs each id once, however many times the folder wakes the app', async () => {
      await send('1', [begin])
      await send('2', [{ op: 'deleteNote', id: 'N1' }])
      await bridge.poll()
      await bridge.poll()
      expect(ops.calls).toHaveLength(1)
    })

    it('after a restart, does not repeat a batch already answered', async () => {
      channel.putCommands(JSON.stringify({ id: '7', ops: [begin] }), clock)
      channel.resultJson = JSON.stringify({ id: '7', ok: true })
      await bridge.poll()
      expect(bridge.status().state).toBe('idle')
    })

    it('ignores commands left from before the app opened', async () => {
      channel.putCommands(JSON.stringify({ id: '1', ops: [begin] }), clock - AI_STALE_MS - 1)
      await bridge.poll()

      expect(bridge.status().state).toBe('idle')
      expect(channel.result()).toMatchObject({ id: '1', ok: false })
      expect(String(channel.result()!['error'])).toMatch(/new id/i)
    })

    it('accepts a begin the AI wrote just before the app opened', async () => {
      channel.putCommands(JSON.stringify({ id: '1', ops: [begin] }), clock - 1000)
      await bridge.poll()
      expect(bridge.status().state).toBe('active')
    })

    it('waits for a file still being written', async () => {
      channel.putCommands('{"id":"1","ops":[', clock)
      await bridge.poll()
      expect(channel.result()).toBeNull()

      channel.putCommands(JSON.stringify({ id: '1', ops: [begin] }), clock)
      await bridge.poll()
      expect(bridge.status().state).toBe('active')
    })

    it('answers broken JSON once it is clearly not going to finish', async () => {
      channel.putCommands('{"id":"5","ops":[oops', clock)
      clock += AI_PARTIAL_MS + 1
      await bridge.poll()

      expect(channel.result()).toMatchObject({ id: '5', ok: false })
      expect(String(channel.result()!['error'])).toMatch(/valid JSON/i)
    })

    it('reads a file saved with a BOM', async () => {
      channel.putCommands('﻿' + JSON.stringify({ id: '1', ops: [begin] }), clock)
      await bridge.poll()
      expect(bridge.status().state).toBe('active')
    })

    it('does not run two polls at once', async () => {
      channel.putCommands(JSON.stringify({ id: '1', ops: [begin] }), clock)
      await Promise.all([bridge.poll(), bridge.poll()])
      expect(statuses.filter((s) => s.state === 'active')).toHaveLength(1)
    })

    it('a failing disk does not break the next poll', async () => {
      const onError = vi.fn()
      const broken = createAiBridge({
        channel: {
          ...channel,
          readCommands: async () => {
            throw new Error('EIO')
          },
          readResult: async () => null,
          writeResult: async () => {},
          writeBoard: async () => {},
          writeGuide: async () => {}
        },
        ops,
        view: async () => ({ notes: [], blocks: [], links: [], trash: [], today: 'x' }),
        now: () => new Date(clock),
        onStatus: () => {},
        onBoardChanged: () => {},
        onError
      })
      await broken.poll()
      await broken.poll()
      expect(onError).toHaveBeenCalledTimes(2)
    })
  })

  describe('an AI that disappears', () => {
    it('turns off after the lease with no activity, so the interface is never stuck', async () => {
      await send('1', [begin])
      clock += AI_LEASE_MS + 1
      await bridge.poll()
      expect(bridge.status()).toMatchObject({ state: 'idle', last: { reason: 'expired' } })
    })

    it('stays on while the AI is working', async () => {
      await send('1', [begin])
      clock += AI_LEASE_MS - 1000
      await send('2', [{ op: 'deleteNote', id: 'N1' }])
      clock += AI_LEASE_MS - 1000
      await bridge.poll()
      expect(bridge.status().state).toBe('active')
    })

    it('edits made straight in the .txt count as activity', async () => {
      await send('1', [begin])
      clock += AI_LEASE_MS - 1000
      await bridge.boardChanged()
      clock += AI_LEASE_MS - 1000
      await bridge.poll()
      expect(bridge.status().state).toBe('active')
    })

    it('refreshes the map when the board changes from outside during a session', async () => {
      await send('1', [begin])
      channel.boardJson = null
      await bridge.boardChanged()
      expect(channel.board()).not.toBeNull()
    })

    it('writes nothing while idle: the folder may be synced between machines', async () => {
      await bridge.boardChanged()
      await bridge.poll()
      expect(channel.boardJson).toBeNull()
      expect(channel.resultJson).toBeNull()
    })

    it('a late AI gets told to begin again, and can', async () => {
      await send('1', [begin])
      clock += AI_LEASE_MS + 1
      await bridge.poll()

      const late = await send('2', [{ op: 'deleteNote', id: 'N1' }])
      expect(String(late!['error'])).toMatch(/begin/)
      await send('3', [begin])
      expect(bridge.status().state).toBe('active')
    })
  })

  describe('closing the folder', () => {
    it('turns AI mode off without a summary for the window', async () => {
      await send('1', [begin])
      await bridge.dispose()
      expect(statuses.at(-1)).toEqual({ state: 'idle' })
    })

    it('stops a running batch before the next operation', async () => {
      await send('0', [begin])
      ops.moveNote = async () => {
        void bridge.dispose()
        return {}
      }
      await send('1', [
        { op: 'moveNote', id: 'N1', position: { x: 0, y: 0 } },
        { op: 'deleteNote', id: 'N1' }
      ])
      expect(ops.calls.map((c) => c[0])).not.toContain('deleteNote')
    })

    it('ignores the folder afterwards', async () => {
      await bridge.dispose()
      channel.putCommands(JSON.stringify({ id: '1', ops: [begin] }), clock)
      await bridge.poll()
      expect(bridge.status().state).toBe('idle')
    })
  })

  describe('showing the work', () => {
    let focus: unknown[]
    let waits: number[]
    let log: string[]

    function pacedBridge() {
      focus = []
      waits = []
      log = []
      return createAiBridge({
        channel,
        ops,
        view: async () => ({ notes: [], blocks: [], links: [], trash: [], today: 'x' }),
        now: () => new Date(clock),
        onStatus: (s) => {
          if (s.state === 'active') log.push(`actions:${s.actions}`)
        },
        onBoardChanged: () => log.push('board'),
        onFocus: (target) => {
          focus.push(target)
          log.push('focus')
        },
        stepMs: 600,
        wait: async (ms) => {
          waits.push(ms)
          clock += ms
          log.push('wait')
        }
      })
    }

    async function run(list: unknown[]) {
      bridge = pacedBridge()
      await send('0', [begin])
      log.length = 0
      await send('1', list)
    }

    it('points at what it just created, with the id the AI could not know', async () => {
      await run([
        { op: 'createBlock', ref: 'b', name: 'Receitas' },
        { op: 'createNote', ref: 'n', title: 'Bolo', blocks: ['b'] }
      ])
      expect(focus).toEqual([
        { kind: 'node', id: 'B1' },
        { kind: 'node', id: 'N2' }
      ])
    })

    it('the window has the new item before being told to look at it', async () => {
      await run([{ op: 'createNote', title: 'Bolo' }])
      expect(log.indexOf('board')).toBeLessThan(log.indexOf('focus'))
    })

    it('shows the count going up during the batch', async () => {
      await run([
        { op: 'moveNote', id: 'N1', position: { x: 0, y: 0 } },
        { op: 'moveNote', id: 'N1', position: { x: 1, y: 0 } }
      ])
      expect(log.filter((l) => l.startsWith('actions'))).toEqual(['actions:1', 'actions:2'])
    })

    it('goes to a note BEFORE deleting it, so the user sees it go', async () => {
      const deleted: string[] = []
      ops.deleteNote = async (id) => {
        deleted.push(id)
        log.push('delete')
        return { trashId: 'T1' }
      }
      await run([{ op: 'deleteNote', id: 'N1' }])

      expect(focus).toEqual([{ kind: 'node', id: 'N1' }])
      expect(log.indexOf('focus')).toBeLessThan(log.indexOf('wait'))
      expect(log.indexOf('wait')).toBeLessThan(log.indexOf('delete'))
    })

    it('stays on a note being deleted longer than the camera takes to arrive', async () => {
      await run([{ op: 'deleteNote', id: 'N1' }])
      expect(waits).toEqual([900])
    })

    it('a batch of deletions respects the same cap', async () => {
      await run(Array.from({ length: 100 }, () => ({ op: 'deleteNote', id: 'N1' })))
      expect(waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(AI_BATCH_BUDGET_MS + 1)
    })

    it('a block being deleted gets the same', async () => {
      await run([{ op: 'deleteBlock', id: 'B9' }])
      expect(focus).toEqual([{ kind: 'node', id: 'B9' }])
    })

    it('points at the first note of a new wire', async () => {
      await run([{ op: 'link', from: 'N1', to: 'N2' }])
      expect(focus).toEqual([{ kind: 'node', id: 'N1' }])
    })

    it('points at the tab that was arranged', async () => {
      await run([{ op: 'arrangeAll', space: 'study' }])
      expect(focus).toEqual([{ kind: 'space', space: 'study' }])
    })

    it('a note moved to the other tab is followed there', async () => {
      await run([{ op: 'setSpace', id: 'N1', space: 'study' }])
      expect(focus).toEqual([{ kind: 'node', id: 'N1' }])
    })

    it('a search moves nothing and costs no time', async () => {
      await run([{ op: 'search', query: 'oi' }])
      expect(focus).toEqual([])
      expect(waits).toEqual([])
    })

    it('a small batch runs at the pace of the camera', async () => {
      await run([
        { op: 'moveNote', id: 'N1', position: { x: 0, y: 0 } },
        { op: 'moveNote', id: 'N1', position: { x: 1, y: 0 } }
      ])
      expect(waits).toEqual([600, 600])
    })

    it('a huge batch is capped: the AI is never left waiting', async () => {
      await run(
        Array.from({ length: 200 }, (_, x) => ({ op: 'moveNote', id: 'N1', position: { x, y: 0 } }))
      )
      expect(waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(AI_BATCH_BUDGET_MS)
    })

    it('a huge batch does not flood the window with the whole board', async () => {
      await run(
        Array.from({ length: 200 }, (_, x) => ({ op: 'moveNote', id: 'N1', position: { x, y: 0 } }))
      )
      const boards = log.filter((l) => l === 'board').length
      expect(boards).toBeLessThanOrEqual(AI_BATCH_BUDGET_MS / AI_MIN_NOTIFY_MS + 2)
      expect(boards).toBeGreaterThan(1)
    })

    it('the end of a huge batch is always shown', async () => {
      const list = Array.from({ length: 200 }, (_, i) => ({
        op: 'moveNote',
        id: `N${i}`,
        position: { x: i, y: 0 }
      }))
      await run(list)
      expect(focus.at(-1)).toEqual({ kind: 'node', id: 'N199' })
    })

    it('an invalid operation does not send the camera anywhere', async () => {
      await run([{ op: 'deleteNote' }])
      expect(focus).toEqual([])
    })

    it('stopping in the middle of a batch refuses the rest', async () => {
      bridge = pacedBridge()
      await send('0', [begin])
      ops.moveNote = async () => {
        bridge.stop()
        return {}
      }
      const result = await send('1', [
        { op: 'moveNote', id: 'N1', position: { x: 0, y: 0 } },
        { op: 'deleteNote', id: 'N1' }
      ])
      expect(result).toMatchObject({ ok: false })
      expect(ops.calls.map((c) => c[0])).not.toContain('deleteNote')
    })

    it('without a pace set, nothing waits', async () => {
      await send('0', [begin])
      const started = Date.now()
      await send('1', [{ op: 'deleteNote', id: 'N1' }])
      expect(Date.now() - started).toBeLessThan(200)
    })
  })

  it('prepare writes the guide into the folder', async () => {
    await bridge.prepare()
    expect(channel.guide).toContain('Note Plot')
  })
})
