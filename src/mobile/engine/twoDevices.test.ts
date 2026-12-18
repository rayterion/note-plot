// O computador e o celular de verdade (o serviço de sincronização e o motor), conversando por um
// servidor de verdade (cliente HTTP + handler + armazenamento), têm de chegar ao mesmo estado.

import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler } from '../../../server/handler'
import { MemorySyncStore } from '../../../server/memoryStore'
import { D1SyncStore } from '../../../server/d1Store'
import { newSqliteD1 } from '../../../server/testing/sqliteD1'
import type { SyncStore } from '../../../server/store'
import type { NoteView } from '../../core/board'
import { contentHash } from '../../core/hash'
import type { Block } from '../../core/model'
import { createPhoneSync, type PhoneSync } from '../../core/phoneSync'
import type { SyncRemote } from '../../core/ports'
import { SyncError } from '../../core/sync'
import { DEFAULT_STUDY_SETTINGS } from '../../core/study'
import { createStudy, type StudyService } from '../../core/studyService'
import { MemoryConfigStore, memoryStudy } from '../../core/testing/memory'
import { FsrsScheduler } from '../../shared/FsrsScheduler'
import { HttpSyncRemote, type FetchLike } from '../../shared/httpSyncRemote'
import { createEngine, type Engine } from './engine'
import { MemoryMobileStore } from './memoryStore'

const CONFIG = { serverUrl: 'https://sync.example.test', token: 'tok', passphrase: 'frase' }
const DAY = 86_400_000
const HOUR = 3_600_000

const block: Block = { id: 'B1', name: 'Biologia', position: { x: 0, y: 0 }, color: 'blue' }

function note(id: string, text = `Pergunta ${id}?\n---\nResposta ${id}`): NoteView {
  return {
    id,
    fileName: `${id}.txt`,
    title: `Card ${id}`,
    text,
    hash: contentHash(text),
    words: 3,
    checks: null,
    position: { x: 0, y: 0 },
    categoryIds: ['B1'],
    tags: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study'
  }
}

interface World {
  clock: number
  notes: NoteView[]
  study: StudyService
  desktop: PhoneSync
  phone: Engine
  phoneStore: MemoryMobileStore
  /** Faz a próxima chamada de rede do computador (ou do celular) falhar. */
  breakNetwork: (who: 'desktop' | 'phone', times?: number) => void
}

async function build(newStore: () => SyncStore): Promise<World> {
  const world = { clock: new Date(2026, 10, 10, 9).getTime() } as World
  const server = createHandler({
    store: newStore(),
    token: CONFIG.token,
    now: () => new Date(world.clock)
  })
  const broken = { desktop: 0, phone: 0 }
  const remoteFor = (who: 'desktop' | 'phone', token: string): SyncRemote => {
    const fetch: FetchLike = async (url, init) => {
      if (broken[who] > 0) {
        broken[who]--
        throw new TypeError('Failed to fetch')
      }
      return server(new Request(url, init))
    }
    return new HttpSyncRemote({ baseUrl: CONFIG.serverUrl, token, fetch })
  }

  world.notes = ['A', 'B', 'C', 'D', 'E', 'F'].map((id) => note(id))
  let n = 0
  world.study = createStudy({
    repo: memoryStudy(),
    scheduler: (s) => new FsrsScheduler(s.retention),
    newId: () => `PC${String(++n).padStart(4, '0')}`,
    now: () => new Date(world.clock),
    installId: 'pc1'
  })
  await world.study.load(world.notes)

  world.desktop = createPhoneSync({
    config: new MemoryConfigStore({ lastFolder: '/n', recentFolders: [], phoneSync: CONFIG }),
    createRemote: (c) => remoteFor('desktop', c.token),
    read: async () => ({
      notes: world.notes,
      blocks: [block],
      data: world.study.data()
    }),
    importReviews: (reviews) => world.study.importReviews(reviews),
    now: () => new Date(world.clock)
  })

  let m = 0
  world.phoneStore = new MemoryMobileStore()
  world.phone = createEngine({
    store: world.phoneStore,
    createRemote: (c) => remoteFor('phone', c.token),
    scheduler: (s) => new FsrsScheduler(s.retention),
    newId: () => `PH${String(++m).padStart(4, '0')}`,
    now: () => new Date(world.clock)
  })
  await world.phone.start()
  await world.phone.configure(CONFIG)

  world.breakNetwork = (who, times = 1) => {
    broken[who] = times
  }
  return world
}

/** As duas pontas concordam sobre o que está para estudar, agora e daqui a alguns dias. */
function expectSameQueues(w: World) {
  const start = w.clock
  for (const days of [0, 1, 2, 4, 9, 30, 120]) {
    w.clock = start + days * DAY
    const desktop = w.study.queue(w.notes).map((q) => `${q.noteId}:${q.status}`)
    const phone = w.phone.queue().map((q) => `${q.noteId}:${q.status}`)
    expect(phone, `daqui a ${days} dias`).toEqual(desktop)
  }
  w.clock = start
}

const stores: [string, () => SyncStore][] = [
  ['memory server', () => new MemorySyncStore()],
  ['D1 (SQLite) server', () => new D1SyncStore(newSqliteD1())]
]

describe.each(stores)('desktop and phone through the real server — %s', (_name, newStore) => {
  let w: World
  beforeEach(async () => {
    w = await build(newStore)
  })

  it('the phone gets the whole deck the computer sent', async () => {
    await w.desktop.sync()

    await w.phone.sync()

    expect(w.phone.queue().map((q) => q.noteId)).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    expect(w.phone.decks()).toEqual({
      total: 6,
      sections: [{ id: 'B1', name: 'Biologia', due: 6 }]
    })
  })

  it('what the phone studies counts on the computer, and they agree on every future day', async () => {
    await w.desktop.sync()
    await w.phone.sync()

    await w.phone.answer('A', 3, 1000)
    w.clock += 5 * 60_000
    await w.phone.answer('B', 4, 1000)
    w.clock += 5 * 60_000
    await w.phone.answer('C', 1, 1000)
    await w.phone.sync()
    const info = await w.desktop.sync()

    expect(info.lastImported).toBe(3)
    expect(w.study.queue(w.notes).map((q) => q.noteId)).not.toContain('A')
    expectSameQueues(w)
  })

  it('what the computer studies counts on the phone', async () => {
    await w.desktop.sync()
    await w.phone.sync()

    await w.study.review(w.notes[3]!, 3, 1000)
    await w.desktop.sync()
    await w.phone.sync()

    expect(w.phone.queue().map((q) => q.noteId)).not.toContain('D')
    expectSameQueues(w)
  })

  it('both studied the same card before talking: nothing is lost and both end up identical', async () => {
    await w.desktop.sync()
    await w.phone.sync()

    await w.study.review(w.notes[0]!, 3, 1000) // computador, 09:00
    w.clock += HOUR
    await w.phone.answer('A', 1, 1000) // celular, 10:00, antes de sincronizar
    await w.phone.sync()
    await w.desktop.sync()
    await w.phone.sync()

    expect(w.study.data().reviews).toHaveLength(2)
    expect((await w.phoneStore.getReviews()).filter((r) => r.noteId === 'A')).toHaveLength(2)
    expectSameQueues(w)
  })

  it('a flaky network on either side loses nothing and still converges', async () => {
    await w.desktop.sync()
    await w.phone.sync()
    await w.phone.answer('A', 3, 1000)
    await w.study.review(w.notes[1]!, 2, 1000)

    w.breakNetwork('phone')
    expect((await w.phone.sync()).lastError?.kind).toBe('network')
    w.breakNetwork('desktop')
    expect((await w.desktop.sync()).lastError?.kind).toBe('network')
    for (let round = 0; round < 3; round++) {
      await w.phone.sync()
      await w.desktop.sync()
    }

    expect(w.phone.status()).toMatchObject({ pending: 0, lastError: null })
    expect(
      w.study
        .data()
        .reviews.map((r) => r.noteId)
        .sort()
    ).toEqual(['A', 'B'])
    expectSameQueues(w)
  })

  it('the same sync run again and again changes nothing (idempotent)', async () => {
    await w.desktop.sync()
    await w.phone.sync()
    await w.phone.answer('A', 3, 1000)

    for (let i = 0; i < 3; i++) {
      await w.phone.sync()
      await w.desktop.sync()
    }

    expect(w.study.data().reviews).toHaveLength(1)
    expect(await w.phoneStore.getReviews()).toHaveLength(1)
    expectSameQueues(w)
  })

  it('editing a card on the computer reaches the phone and keeps the phone history', async () => {
    await w.desktop.sync()
    await w.phone.sync()
    await w.phone.answer('A', 3, 1000)
    await w.phone.sync()

    w.notes = w.notes.map((n) =>
      n.id === 'A' ? note('A', 'Pergunta nova?\n---\nResposta nova') : n
    )
    await w.desktop.sync()
    await w.phone.sync()

    expect(w.phone.card('A').front).toBe('Pergunta nova?')
    expect(await w.phoneStore.getReviews()).toHaveLength(1)
  })

  it('a computer that studied for weeks hands its whole history to a brand-new phone', async () => {
    for (let day = 0; day < 20; day++) {
      for (const n of w.notes.slice(0, 4)) {
        if (w.study.queue(w.notes).some((q) => q.noteId === n.id)) {
          await w.study.review(n, 3, 1000)
        }
      }
      w.clock += DAY
    }
    await w.desktop.sync()

    await w.phone.sync()

    expect(w.study.data().reviews.length).toBeGreaterThan(4)
    expect((await w.phoneStore.getReviews()).length).toBe(w.study.data().reviews.length)
    expectSameQueues(w)
  })

  it('a wrong passphrase on the phone is explained and never corrupts anything', async () => {
    await w.desktop.sync()
    await w.phone.configure({ ...CONFIG, passphrase: 'errada' })

    const status = await w.phone.sync()

    expect(status.lastError).toMatchObject({ kind: 'passphrase' })
    expect(status.hasDeck).toBe(false)
  })

  it('a wrong token on the phone is told apart from a network failure', async () => {
    await w.desktop.sync()
    await w.phone.configure({ ...CONFIG, token: 'outro-token' })

    expect((await w.phone.sync()).lastError).toMatchObject({ kind: 'auth' })
  })

  it('the server never sees the text of a card', async () => {
    const seen: string[] = []
    const handler = createHandler({ store: newStore(), token: CONFIG.token, now: () => new Date() })
    const spy: FetchLike = async (url, init) => {
      seen.push(String(init?.body ?? ''))
      return handler(new Request(url, init))
    }
    const secret = note('S', 'Segredo industrial XYZ?\n---\nResposta confidencial')
    const desktop = createPhoneSync({
      config: new MemoryConfigStore({ lastFolder: '/n', recentFolders: [], phoneSync: CONFIG }),
      createRemote: () =>
        new HttpSyncRemote({ baseUrl: CONFIG.serverUrl, token: CONFIG.token, fetch: spy }),
      read: async () => ({
        notes: [secret],
        blocks: [block],
        data: { cards: [], reviews: [], settings: DEFAULT_STUDY_SETTINGS }
      }),
      importReviews: async () => 0,
      now: () => new Date()
    })

    await desktop.sync()

    expect(seen.join('\n')).not.toContain('Segredo')
    expect(seen.join('\n')).not.toContain('confidencial')
    expect(seen.some((body) => body.includes('np1$'))).toBe(true)
  })
})

describe('SyncError kinds survive the whole stack', () => {
  it('SyncError is what the engine reports (sanity for the UI mapping)', () => {
    expect(new SyncError('auth', 'x').kind).toBe('auth')
  })
})
