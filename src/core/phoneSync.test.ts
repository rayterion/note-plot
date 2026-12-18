import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoteView } from './board'
import { contentHash } from './hash'
import type { Block, PhoneSyncConfig, Review, StudyCardMeta } from './model'
import { createPhoneSync, type PhoneSyncDeps, type PhoneSyncSource } from './phoneSync'
import { parseSnapshot } from './phoneSnapshot'
import { open } from './seal'
import { DEFAULT_STUDY_SETTINGS } from './study'
import { SyncError } from './sync'
import { MemoryConfigStore, MemoryRemote } from './testing/memory'

const CONFIG: PhoneSyncConfig = {
  serverUrl: 'https://sync.example.test',
  token: 'tok',
  passphrase: 'frase de teste'
}

const NOW = new Date('2026-11-10T12:00:00.000Z')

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

const block: Block = { id: 'B1', name: 'Biologia', position: { x: 0, y: 0 }, color: 'blue' }
const meta = (id: string): StudyCardMeta => ({
  id,
  addedAt: '2026-11-03T08:00:00.000Z',
  suspended: false,
  buriedUntil: null
})

const review = (id: string, noteId: string, installId = 'pc1'): Review => ({
  id,
  noteId,
  at: '2026-11-04T09:00:00.000Z',
  rating: 3,
  durationMs: 1000,
  contentHash: 'h',
  installId
})

interface World {
  notes: NoteView[]
  reviews: Review[]
  folderOpen: boolean
}

let remote: MemoryRemote
let config: MemoryConfigStore
let world: World
let imported: Review[][]
let errors: unknown[]

function source(): PhoneSyncSource | null {
  if (!world.folderOpen) return null
  return {
    notes: world.notes,
    blocks: [block],
    data: {
      cards: world.notes.map((n) => meta(n.id)),
      reviews: [...world.reviews],
      settings: DEFAULT_STUDY_SETTINGS
    }
  }
}

function make(over: Partial<PhoneSyncDeps> = {}) {
  return createPhoneSync({
    config,
    createRemote: () => remote,
    read: async () => source(),
    importReviews: async (reviews) => {
      const have = new Set(world.reviews.map((r) => r.id))
      const fresh = reviews.filter((r) => !have.has(r.id))
      world.reviews.push(...fresh)
      imported.push(fresh)
      return fresh.length
    },
    now: () => NOW,
    onError: (e) => errors.push(e),
    ...over
  })
}

beforeEach(() => {
  remote = new MemoryRemote()
  config = new MemoryConfigStore({
    lastFolder: '/notas',
    recentFolders: ['/notas'],
    installId: 'pc1',
    phoneSync: CONFIG
  })
  world = { notes: [note('A'), note('B')], reviews: [], folderOpen: true }
  imported = []
  errors = []
})

afterEach(() => {
  vi.useRealTimers()
})

describe('configuration', () => {
  it('is off until configured, and says so without touching the network', async () => {
    config = new MemoryConfigStore()
    const phone = make()

    expect(await phone.info()).toMatchObject({ state: 'off', serverUrl: '' })
    expect((await phone.sync()).state).toBe('off')
    expect(remote.calls).toEqual([])
  })

  it('info reports the address and whether secrets are set, never the secrets themselves', async () => {
    const info = await make().info()

    expect(info).toMatchObject({
      state: 'idle',
      serverUrl: CONFIG.serverUrl,
      tokenSet: true,
      passphraseSet: true
    })
    expect(JSON.stringify(info)).not.toContain('tok"')
    expect(JSON.stringify(info)).not.toContain(CONFIG.passphrase)
  })

  it('configure saves into the local config and keeps everything else in it', async () => {
    config = new MemoryConfigStore({
      lastFolder: '/notas',
      recentFolders: ['/notas'],
      installId: 'pc1'
    })

    await make().configure(CONFIG)

    expect(config.config).toEqual({
      lastFolder: '/notas',
      recentFolders: ['/notas'],
      installId: 'pc1',
      phoneSync: CONFIG
    })
  })

  it('configure(null) turns the sync off and forgets the secrets', async () => {
    const phone = make()

    await phone.configure(null)

    expect(config.config.phoneSync).toBeUndefined()
    expect((await phone.info()).state).toBe('off')
  })

  it('trims the address and token, and refuses blank fields', async () => {
    const phone = make()

    await phone.configure({ serverUrl: ' https://x.test/ ', token: ' t ', passphrase: 'p' })
    expect(config.config.phoneSync).toEqual({
      serverUrl: 'https://x.test',
      token: 't',
      passphrase: 'p'
    })

    for (const bad of [
      { ...CONFIG, serverUrl: '  ' },
      { ...CONFIG, token: '' },
      { ...CONFIG, passphrase: '' }
    ]) {
      await expect(phone.configure(bad)).rejects.toThrow(/preencha/i)
    }
  })
})

describe('sync', () => {
  it('uploads the deck sealed, and what the phone opens is what the computer has', async () => {
    const phone = make()

    const info = await phone.sync()

    expect(info).toMatchObject({ state: 'idle', lastError: null, lastSyncAt: NOW.toISOString() })
    const text = await open(remote.deck?.sealed ?? '', CONFIG.passphrase)
    const snapshot = parseSnapshot(text)
    expect(snapshot?.cards.map((c) => c.id)).toEqual(['A', 'B'])
    expect(snapshot?.blocks).toEqual([{ id: 'B1', name: 'Biologia' }])
    expect(remote.deck?.sealed).not.toContain('Pergunta')
  })

  it('does nothing while no folder is open (nothing to send, not an error)', async () => {
    world.folderOpen = false

    const info = await make().sync()

    expect(info).toMatchObject({ state: 'idle', lastError: null, lastSyncAt: null })
    expect(remote.calls).toEqual([])
  })

  it('pushes the reviews the server does not have yet, once', async () => {
    world.reviews = [review('R1', 'A'), review('R2', 'B')]
    const phone = make()

    await phone.sync()
    await phone.sync()

    expect(remote.reviews.map((r) => r.id)).toEqual(['R1', 'R2'])
    expect(remote.calls.filter((c) => c.startsWith('pushReviews'))).toEqual(['pushReviews:2'])
  })

  it('brings in reviews made on the phone and tells the window how many', async () => {
    remote.reviews = [review('P1', 'A', 'iphone'), review('P2', 'B', 'iphone')]
    const onImported = vi.fn()
    const phone = make({ onImported })

    const info = await phone.sync()

    expect(world.reviews.map((r) => r.id)).toEqual(['P1', 'P2'])
    expect(onImported).toHaveBeenCalledWith(2)
    expect(info.lastImported).toBe(2)
  })

  it('does not echo imported reviews back to the server', async () => {
    remote.reviews = [review('P1', 'A', 'iphone')]
    const phone = make()

    await phone.sync()
    remote.calls.length = 0
    await phone.sync()

    expect(remote.calls.some((c) => c.startsWith('pushReviews'))).toBe(false)
  })

  it('a later sync only asks for what is new (cursor kept in memory)', async () => {
    const phone = make()
    await phone.sync()
    remote.reviews.push(review('P9', 'A', 'iphone'))
    remote.calls.length = 0

    await phone.sync()

    expect(remote.calls).toContain('pullReviews:0')
    expect(world.reviews.map((r) => r.id)).toEqual(['P9'])
    remote.calls.length = 0
    await phone.sync()
    expect(remote.calls.filter((c) => c.startsWith('pullReviews'))).toEqual(['pullReviews:1'])
  })

  it('studying alone never re-uploads the deck, but changing a card does', async () => {
    const phone = make()
    await phone.sync()
    remote.calls.length = 0

    world.reviews.push(review('R1', 'A'))
    await phone.sync()
    expect(remote.calls).not.toContain('putDeck')

    world.notes = [note('A', 'Outra?\n---\nSim'), note('B')]
    await phone.sync()
    expect(remote.calls).toContain('putDeck')
  })

  it('picks up reviews that arrived on the folder from another computer (not only its own)', async () => {
    const phone = make()
    await phone.sync()

    world.reviews.push(review('FROM-UBUNTU', 'A', 'pc2'))
    await phone.sync()

    expect(remote.reviews.map((r) => r.id)).toEqual(['FROM-UBUNTU'])
  })
})

describe('isSent', () => {
  it('is true once the server has the review (pushed or pulled), false before and after a reset', async () => {
    world.reviews = [review('R1', 'A')]
    remote.reviews = [review('P1', 'A', 'iphone')]
    const phone = make()
    expect(phone.isSent('R1')).toBe(false)

    await phone.sync()

    expect(phone.isSent('R1')).toBe(true)
    expect(phone.isSent('P1')).toBe(true)
    expect(phone.isSent('NOVA')).toBe(false)

    await phone.configure(CONFIG)
    expect(phone.isSent('R1')).toBe(false)
  })

  it('stays false for a review made after the last run (it can still be undone)', async () => {
    const phone = make()
    await phone.sync()

    world.reviews.push(review('R2', 'A'))

    expect(phone.isSent('R2')).toBe(false)
  })
})

describe('failures', () => {
  it('a network failure is reported, never thrown, and the next try completes the job', async () => {
    world.reviews = [review('R1', 'A')]
    const phone = make()
    remote.failNext = new SyncError('network', 'Sem conexão com o servidor')

    const failed = await phone.sync()

    expect(failed).toMatchObject({
      state: 'idle',
      lastError: { kind: 'network', message: 'Sem conexão com o servidor' }
    })
    expect(failed.lastSyncAt).toBeNull()

    const ok = await phone.sync()
    expect(ok.lastError).toBeNull()
    expect(remote.reviews.map((r) => r.id)).toEqual(['R1'])
    expect(remote.deck).not.toBeNull()
  })

  it('a failure halfway (deck sent, reviews failed) is retried without losing or duplicating anything', async () => {
    world.reviews = [review('R1', 'A')]
    const phone = make()
    const real = remote.pushReviews.bind(remote)
    let first = true
    remote.pushReviews = async (reviews) => {
      if (first) {
        first = false
        throw new SyncError('server', 'Erro do servidor (500)')
      }
      return real(reviews)
    }

    expect((await phone.sync()).lastError?.kind).toBe('server')
    expect((await phone.sync()).lastError).toBeNull()

    expect(remote.reviews.map((r) => r.id)).toEqual(['R1'])
  })

  it('a wrong token and a wrong passphrase keep their own kind so the screen can say what to fix', async () => {
    const phone = make()
    remote.failNext = new SyncError('auth', 'Token recusado pelo servidor')

    expect((await phone.sync()).lastError?.kind).toBe('auth')
  })

  it('an unexpected error is reported as an unknown failure and handed to onError', async () => {
    const phone = make()
    remote.failNext = new Error('algo inesperado')

    const info = await phone.sync()

    expect(info.lastError).toMatchObject({ kind: 'unknown' })
    expect(errors).toHaveLength(1)
  })

  it('a reading failure of the folder is reported too', async () => {
    const phone = make({
      read: async () => {
        throw new Error('pasta sumiu')
      }
    })

    expect((await phone.sync()).lastError?.kind).toBe('unknown')
  })

  it('an invalid address is reported as an error of the sync, not a crash', async () => {
    const phone = make({
      createRemote: () => {
        throw new SyncError('bad-response', 'O endereço do servidor precisa começar com https://')
      }
    })

    expect((await phone.sync()).lastError?.kind).toBe('bad-response')
  })
})

describe('concurrency and reconfiguring', () => {
  it('two syncs at once share one run', async () => {
    const phone = make()

    const [a, b] = await Promise.all([phone.sync(), phone.sync()])

    expect(a).toEqual(b)
    expect(remote.calls.filter((c) => c === 'putDeck')).toHaveLength(1)
  })

  it('reports "syncing" while a run is in flight', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const phone = make({
      read: async () => {
        await gate
        return source()
      }
    })

    const running = phone.sync()
    expect((await phone.info()).state).toBe('syncing')
    release()
    await running

    expect((await phone.info()).state).toBe('idle')
  })

  it('turning the sync off in the middle of a run stops it before anything else is sent', async () => {
    world.reviews = [review('R1', 'A')]
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const phone = make({
      read: async () => {
        const read = source()
        await gate
        return read
      }
    })

    const running = phone.sync()
    await phone.configure(null)
    release()
    const info = await running

    expect(remote.calls).toEqual([])
    expect(info.state).toBe('off')
  })

  it('new settings start over: the deck is sent again and reviews are pulled from the start', async () => {
    const phone = make()
    await phone.sync()
    remote.calls.length = 0

    await phone.configure({ ...CONFIG, passphrase: 'outra frase' })
    await phone.sync()

    expect(remote.calls).toContain('putDeck')
    expect(remote.calls).toContain('pullReviews:0')
    expect(parseSnapshot(await open(remote.deck?.sealed ?? '', 'outra frase'))).not.toBeNull()
  })
})

describe('automatic runs', () => {
  it('changed() waits for a quiet moment and then syncs once', async () => {
    vi.useFakeTimers()
    const phone = make({ debounceMs: 5000 })

    phone.changed()
    await vi.advanceTimersByTimeAsync(3000)
    phone.changed()
    await vi.advanceTimersByTimeAsync(3000)
    // 6 s depois do primeiro aviso, mas só 3 s depois do último: ainda não começou.
    expect((await phone.info()).state).toBe('idle')
    expect(remote.calls).toEqual([])

    await vi.advanceTimersByTimeAsync(2500)
    // A cifra roda de verdade (WebCrypto), fora do relógio de mentira: espera o ciclo em andamento.
    expect((await phone.info()).state).toBe('syncing')
    await phone.sync()

    expect(remote.calls.filter((c) => c === 'putDeck')).toHaveLength(1)
  })

  it('changed() does nothing when the sync is not configured', async () => {
    vi.useFakeTimers()
    config = new MemoryConfigStore()
    const phone = make({ debounceMs: 100 })

    phone.changed()
    await vi.advanceTimersByTimeAsync(1000)

    expect(remote.calls).toEqual([])
  })

  it('start() syncs now and then on a schedule; stop() ends the schedule', async () => {
    vi.useFakeTimers()
    const phone = make({ pollMs: 60_000 })
    const pulls = () => remote.calls.filter((c) => c.startsWith('pullReviews')).length

    phone.start()
    expect((await phone.info()).state).toBe('syncing')
    await phone.sync()
    expect(pulls()).toBe(1)

    // O deck não mudou: este ciclo não cifra nada e termina só com microtarefas.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(pulls()).toBe(2)

    phone.stop()
    await vi.advanceTimersByTimeAsync(180_000)
    expect((await phone.info()).state).toBe('idle')
    expect(pulls()).toBe(2)
  })

  it('stop() also cancels a pending changed()', async () => {
    vi.useFakeTimers()
    const phone = make({ debounceMs: 1000 })

    phone.changed()
    phone.stop()
    await vi.advanceTimersByTimeAsync(5000)

    expect((await phone.info()).state).toBe('idle')
    expect(remote.calls).toEqual([])
  })
})
