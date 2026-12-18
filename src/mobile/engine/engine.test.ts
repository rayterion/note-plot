import { beforeEach, describe, expect, it } from 'vitest'
import type { NoteView } from '../../core/board'
import { contentHash } from '../../core/hash'
import type { Review } from '../../core/model'
import { buildSnapshot } from '../../core/phoneSnapshot'
import { DEFAULT_STUDY_SETTINGS, NO_BLOCK } from '../../core/study'
import { SyncError, uploadDeck } from '../../core/sync'
import { FakeScheduler, MemoryRemote } from '../../core/testing/memory'
import { createEngine, type Engine } from './engine'
import { MemoryMobileStore } from './memoryStore'

const CONFIG = { serverUrl: 'https://sync.example.test', token: 'tok', passphrase: 'frase' }
const DAY = 86_400_000

let clock: number
let remote: MemoryRemote
let store: MemoryMobileStore
let ids: number

function note(id: string, over: Partial<NoteView> = {}): NoteView {
  const text = over.text ?? `Pergunta ${id}?\n---\nResposta ${id}`
  return {
    id,
    fileName: `${id}.txt`,
    title: `Card ${id}`,
    text,
    hash: contentHash(text),
    words: 3,
    checks: null,
    position: { x: 0, y: 0 },
    categoryIds: [],
    tags: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study',
    ...over
  }
}

const blocks = [
  { id: 'B1', name: 'Biologia', position: { x: 0, y: 0 }, color: 'blue' as const },
  { id: 'B2', name: 'Álgebra', position: { x: 0, y: 0 }, color: 'red' as const }
]

async function publish(notes: NoteView[], settings = DEFAULT_STUDY_SETTINGS) {
  const snapshot = buildSnapshot({
    notes,
    blocks,
    cards: notes.map((n) => ({
      id: n.id,
      addedAt: '2026-11-03T08:00:00.000Z',
      suspended: false,
      buriedUntil: null
    })),
    settings,
    now: new Date(clock)
  })
  await uploadDeck(remote, snapshot, CONFIG.passphrase, null)
}

const review = (id: string, noteId: string, over: Partial<Review> = {}): Review => ({
  id,
  noteId,
  at: new Date(clock).toISOString(),
  rating: 3,
  durationMs: 1000,
  contentHash: 'h',
  installId: 'pc1',
  ...over
})

function make(over: { store?: MemoryMobileStore; remote?: MemoryRemote } = {}): Engine {
  return createEngine({
    store: over.store ?? store,
    createRemote: () => over.remote ?? remote,
    scheduler: () => new FakeScheduler(),
    newId: () => `ID${String(++ids).padStart(4, '0')}`,
    now: () => new Date(clock)
  })
}

async function ready(notes = [note('A'), note('B')]): Promise<Engine> {
  await publish(notes)
  const engine = make()
  await engine.start()
  await engine.configure(CONFIG)
  await engine.sync()
  return engine
}

beforeEach(() => {
  clock = new Date(2026, 10, 10, 10).getTime()
  remote = new MemoryRemote()
  store = new MemoryMobileStore()
  ids = 0
})

describe('first run', () => {
  it('starts unconfigured, with nothing to study', async () => {
    const engine = make()

    expect(await engine.start()).toMatchObject({
      configured: false,
      hasDeck: false,
      syncing: false,
      pending: 0,
      lastError: null
    })
    expect(engine.queue()).toEqual([])
    expect(engine.decks()).toEqual({ total: 0, sections: [] })
  })

  it('gives this device its own id, once, and keeps it', async () => {
    await make().start()
    const first = (await store.getMeta()).installId
    await make().start()

    expect(first).toMatch(/^iphone-/)
    expect((await store.getMeta()).installId).toBe(first)
  })

  it('configure keeps the settings on the device', async () => {
    const engine = make()
    await engine.start()

    await engine.configure(CONFIG)

    expect(await store.getConfig()).toEqual(CONFIG)
    expect(engine.status().configured).toBe(true)
  })

  it('refuses blank fields', async () => {
    const engine = make()
    await engine.start()

    await expect(engine.configure({ ...CONFIG, token: '' })).rejects.toThrow(/preencha/i)
  })

  it('with the computer not having sent anything yet, says so instead of failing', async () => {
    const engine = make()
    await engine.start()
    await engine.configure(CONFIG)

    const status = await engine.sync()

    expect(status).toMatchObject({ hasDeck: false, lastError: null, waitingForDeck: true })
  })
})

describe('downloading the deck', () => {
  it('gets the cards, grouped in decks by block with how many are due', async () => {
    const engine = await ready([
      note('A', { categoryIds: ['B1'] }),
      note('B', { categoryIds: ['B1', 'B2'] }),
      note('C', { categoryIds: ['B2'] }),
      note('D')
    ])

    expect(engine.decks()).toEqual({
      total: 4,
      sections: [
        { id: 'B2', name: 'Álgebra', due: 2 },
        { id: 'B1', name: 'Biologia', due: 2 },
        { id: NO_BLOCK, name: 'Sem bloco', due: 1 }
      ]
    })
  })

  it('does not list "Sem bloco" when every card belongs to a block', async () => {
    const engine = await ready([note('A', { categoryIds: ['B1'] })])

    expect(engine.decks().sections.map((s) => s.id)).toEqual(['B1'])
  })

  it('the queue can be limited to chosen decks', async () => {
    const engine = await ready([
      note('A', { categoryIds: ['B1'] }),
      note('C', { categoryIds: ['B2'] })
    ])

    expect(engine.queue(['B2']).map((q) => q.noteId)).toEqual(['C'])
    expect(
      engine
        .queue()
        .map((q) => q.noteId)
        .sort()
    ).toEqual(['A', 'C'])
  })

  it('applies the study settings of the computer (daily limit of new cards)', async () => {
    await publish([note('A'), note('B'), note('C')], { ...DEFAULT_STUDY_SETTINGS, newPerDay: 2 })
    const engine = make()
    await engine.start()
    await engine.configure(CONFIG)
    await engine.sync()

    expect(engine.queue()).toHaveLength(2)
  })

  it('does not download the deck again when it has not changed', async () => {
    const engine = await ready()
    remote.calls.length = 0

    await engine.sync()

    expect(remote.calls.filter((c) => c === 'getDeck')).toHaveLength(1) // pergunta, mas recebe "igual"
    expect((await store.getDeck())?.fingerprint).toBe(remote.deck?.fingerprint)
  })

  it('a changed deck replaces the cards but keeps every review made on the phone', async () => {
    const engine = await ready([note('A'), note('B')])
    await engine.answer('A', 3, 1000)
    await publish([note('A', { text: 'Nova pergunta?\n---\nNova resposta' }), note('B'), note('C')])

    await engine.sync()

    expect(engine.card('A').front).toBe('Nova pergunta?')
    expect(
      engine
        .queue()
        .map((q) => q.noteId)
        .sort()
    ).toEqual(['B', 'C'])
    expect((await store.getReviews()).map((r) => r.noteId)).toEqual(['A'])
  })

  it('a card deleted on the computer disappears, and its reviews do no harm', async () => {
    const engine = await ready([note('A'), note('B')])
    await engine.answer('A', 3, 1000)
    await publish([note('B')])

    await engine.sync()

    expect(engine.queue().map((q) => q.noteId)).toEqual(['B'])
    expect(() => engine.card('A')).toThrow()
  })

  it('a wrong passphrase is reported as such and nothing is lost', async () => {
    await publish([note('A')])
    const engine = make()
    await engine.start()
    await engine.configure({ ...CONFIG, passphrase: 'errada' })

    const status = await engine.sync()

    expect(status.lastError).toMatchObject({ kind: 'passphrase' })
    expect(status.hasDeck).toBe(false)
  })
})

describe('studying', () => {
  it('a card shows the question, the answer and what each button schedules', async () => {
    const engine = await ready([note('A', { text: 'Capital da França?\n---\nParis' })])

    expect(engine.card('A')).toMatchObject({
      noteId: 'A',
      title: 'Card A',
      front: 'Capital da França?',
      back: 'Paris',
      blanks: 0
    })
    expect(engine.card('A').preview.map((p) => p.rating)).toEqual([1, 2, 3, 4])
    expect(engine.card('A').preview.every((p) => p.label.length > 0)).toBe(true)
  })

  it('a cloze card keeps its blanks in the source for the screen to hide or show', async () => {
    const engine = await ready([note('A', { text: 'A capital é {{c1::Paris}}.' })])

    expect(engine.card('A')).toMatchObject({
      front: 'A capital é {{c1::Paris}}.',
      back: '',
      blanks: 1
    })
  })

  it('a card with no question mark in it shows only its title on the front', async () => {
    const engine = await ready([note('A', { text: 'Só o conteúdo do card' })])

    expect(engine.card('A')).toMatchObject({ front: null, back: 'Só o conteúdo do card' })
  })

  it('an answer is a review made by this device and takes the card off the queue', async () => {
    const engine = await ready()

    await engine.answer('A', 3, 4200)

    expect(engine.queue().map((q) => q.noteId)).toEqual(['B'])
    const [saved] = await store.getReviews()
    expect(saved).toMatchObject({
      noteId: 'A',
      rating: 3,
      durationMs: 4200,
      contentHash: contentHash('Pergunta A?\n---\nResposta A')
    })
    expect(saved?.installId).toMatch(/^iphone-/)
    expect(engine.status().pending).toBe(1)
  })

  it('works offline: everything is saved on the device, nothing is lost if the server is down', async () => {
    const engine = await ready()
    remote.failNext = new SyncError('network', 'Sem conexão com o servidor')

    await engine.answer('A', 3, 1000)
    const status = await engine.sync()

    expect(status.lastError).toMatchObject({ kind: 'network' })
    expect(status.pending).toBe(1)
    expect(remote.reviews).toEqual([])
  })

  it('what was studied survives closing the app', async () => {
    const first = await ready()
    await first.answer('A', 3, 1000)

    const reopened = make()
    await reopened.start()

    expect(reopened.queue().map((q) => q.noteId)).toEqual(['B'])
    expect(reopened.status()).toMatchObject({ configured: true, hasDeck: true, pending: 1 })
  })

  it('answering a card that does not exist is an error, not a silent no-op', async () => {
    const engine = await ready()

    await expect(engine.answer('NOPE', 3, 1000)).rejects.toThrow()
  })

  it('rating 1 ("Errei") keeps the card coming back; the others schedule it for later', async () => {
    const engine = await ready([note('A'), note('B')])

    await engine.answer('A', 1, 1000)
    await engine.answer('B', 4, 1000)
    clock += 1 * DAY

    const due = engine.queue().map((q) => q.noteId)
    expect(due).toContain('A')
    expect(due).not.toContain('B')
  })
})

describe('undo', () => {
  it('takes back the last answer while it is still only on the phone', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)
    expect(engine.canUndo()).toBe(true)

    await expect(engine.undo()).resolves.toBe('A')

    expect(
      engine
        .queue()
        .map((q) => q.noteId)
        .sort()
    ).toEqual(['A', 'B'])
    expect(await store.getReviews()).toEqual([])
    expect(engine.status().pending).toBe(0)
    expect(engine.canUndo()).toBe(false)
  })

  it('cannot take back an answer the server already has (it would come back)', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)
    await engine.sync()

    expect(engine.canUndo()).toBe(false)
    await expect(engine.undo()).resolves.toBeNull()
    expect(engine.queue().map((q) => q.noteId)).toEqual(['B'])
  })

  it('has nothing to undo at the start, even if a previous session answered', async () => {
    const first = await ready()
    await first.answer('A', 3, 1000)
    const reopened = make()
    await reopened.start()

    expect(reopened.canUndo()).toBe(false)
  })
})

describe('syncing reviews', () => {
  it('sends what is in the outbox once, and empties it', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)
    await engine.answer('B', 2, 1000)

    const status = await engine.sync()

    expect(remote.reviews.map((r) => r.noteId).sort()).toEqual(['A', 'B'])
    expect(status.pending).toBe(0)
    expect(status.lastError).toBeNull()
    expect(status.lastSyncAt).toBe(new Date(clock).toISOString())

    remote.calls.length = 0
    await engine.sync()
    expect(remote.calls.some((c) => c.startsWith('pushReviews'))).toBe(false)
  })

  it('brings in what the computer reviewed, and those cards leave the queue', async () => {
    const engine = await ready()
    remote.reviews = [review('PC1', 'A')]

    await engine.sync()

    expect(engine.queue().map((q) => q.noteId)).toEqual(['B'])
    expect((await store.getMeta()).cursor).toBe(1)
  })

  it('keeps the same cursor and reviews when a push fails, and finishes the job next time', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)
    remote.failNext = new SyncError('server', 'Erro do servidor (500)')

    expect((await engine.sync()).lastError?.kind).toBe('server')
    const ok = await engine.sync()

    expect(ok.lastError).toBeNull()
    expect(remote.reviews.map((r) => r.noteId)).toEqual(['A'])
    expect(ok.pending).toBe(0)
  })

  it('a rejected token is reported as "auth"', async () => {
    const engine = await ready()
    remote.failNext = new SyncError('auth', 'Token recusado pelo servidor')

    expect((await engine.sync()).lastError?.kind).toBe('auth')
  })

  it('the same review arriving twice (own echo) is counted once', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)

    await engine.sync()
    await engine.sync()

    expect(await store.getReviews()).toHaveLength(1)
  })

  it('two syncs at once share one run', async () => {
    const engine = await ready()
    remote.calls.length = 0

    await Promise.all([engine.sync(), engine.sync()])

    expect(remote.calls.filter((c) => c === 'getDeck')).toHaveLength(1)
  })

  it('tells listeners when something changes, and stops when they leave', async () => {
    const engine = make()
    await engine.start()
    let calls = 0
    const stop = engine.subscribe(() => calls++)

    await engine.configure(CONFIG)
    const afterConfigure = calls
    stop()
    await engine.sync()

    expect(afterConfigure).toBeGreaterThan(0)
    expect(calls).toBe(afterConfigure)
  })
})

describe('verify (try a connection without committing to it)', () => {
  it('passes for the right server, token and passphrase, and changes nothing', async () => {
    await publish([note('A')])
    const engine = make()
    await engine.start()

    await expect(engine.verify(CONFIG)).resolves.toBeUndefined()

    expect(engine.status().configured).toBe(false)
    expect(await store.getConfig()).toBeNull()
    expect(await store.getDeck()).toBeNull()
  })

  it('passes when the computer has not sent the deck yet (nothing to check the passphrase against)', async () => {
    const engine = make()
    await engine.start()

    await expect(engine.verify(CONFIG)).resolves.toBeUndefined()
  })

  it('a wrong token fails as "auth"', async () => {
    const engine = make()
    await engine.start()
    remote.failNext = new SyncError('auth', 'Token recusado pelo servidor')

    await expect(engine.verify(CONFIG)).rejects.toMatchObject({ kind: 'auth' })
  })

  it('a wrong passphrase fails as "passphrase"', async () => {
    await publish([note('A')])
    const engine = make()
    await engine.start()

    await expect(engine.verify({ ...CONFIG, passphrase: 'errada' })).rejects.toMatchObject({
      kind: 'passphrase'
    })
  })

  it('an unreachable server fails as "network"', async () => {
    const engine = make()
    await engine.start()
    remote.failNext = new SyncError('network', 'Sem conexão com o servidor')

    await expect(engine.verify(CONFIG)).rejects.toMatchObject({ kind: 'network' })
  })

  it('a failed check leaves a working connection exactly as it was', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)
    remote.failNext = new SyncError('auth', 'Token recusado pelo servidor')

    await expect(engine.verify({ ...CONFIG, token: 'outro' })).rejects.toBeInstanceOf(SyncError)

    expect(engine.status()).toMatchObject({ configured: true, hasDeck: true, pending: 1 })
    expect(await store.getConfig()).toEqual(CONFIG)
  })

  it('blank fields are refused before any network call', async () => {
    const engine = make()
    await engine.start()

    await expect(engine.verify({ ...CONFIG, passphrase: '' })).rejects.toThrow(/preencha/i)
    expect(remote.calls).toEqual([])
  })
})

describe('serverUrl', () => {
  it('is null until connected, then the address as saved', async () => {
    const engine = make()
    expect(engine.serverUrl()).toBeNull()
    await engine.start()
    await engine.configure({ ...CONFIG, serverUrl: ` ${CONFIG.serverUrl}/ ` })

    expect(engine.serverUrl()).toBe(CONFIG.serverUrl)

    await engine.configure(null)
    expect(engine.serverUrl()).toBeNull()
  })
})

describe('changing or removing the server', () => {
  it('another server starts clean: the old deck and reviews are not mixed with the new ones', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)

    await engine.configure({ ...CONFIG, serverUrl: 'https://outro.example.test' })

    expect(engine.status()).toMatchObject({ configured: true, hasDeck: false, pending: 0 })
    expect(await store.getReviews()).toEqual([])
    expect(engine.queue()).toEqual([])
  })

  it('the same server with a corrected passphrase keeps the unsent reviews', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)

    await engine.configure({ ...CONFIG, passphrase: 'frase nova' })

    expect(engine.status().pending).toBe(1)
    expect(await store.getReviews()).toHaveLength(1)
  })

  it('a trailing slash or spaces in the address do not make it a different server', async () => {
    const engine = await ready()
    await engine.answer('A', 3, 1000)

    await engine.configure({ ...CONFIG, serverUrl: `  ${CONFIG.serverUrl}/ ` })

    expect(engine.status().pending).toBe(1)
  })

  it('configure(null) disconnects and wipes the deck and the reviews, but the device keeps its id', async () => {
    const engine = await ready()
    const installId = (await store.getMeta()).installId

    await engine.configure(null)

    expect(engine.status()).toMatchObject({ configured: false, hasDeck: false })
    expect(await store.getDeck()).toBeNull()
    expect((await store.getMeta()).installId).toBe(installId)
  })
})
