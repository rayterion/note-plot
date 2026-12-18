// Montagem comum dos testes das telas do celular: um motor de verdade, com armazenamento e servidor
// na memória, e um baralho já publicado pelo "computador".

import type { NoteView } from '../../core/board'
import { contentHash } from '../../core/hash'
import { buildSnapshot } from '../../core/phoneSnapshot'
import { DEFAULT_STUDY_SETTINGS } from '../../core/study'
import { uploadDeck } from '../../core/sync'
import { FakeScheduler, MemoryRemote } from '../../core/testing/memory'
import { createEngine, type Engine } from '../engine/engine'
import { MemoryMobileStore } from '../engine/memoryStore'

export const CONFIG = { serverUrl: 'https://sync.example.test', token: 'tok', passphrase: 'frase' }

export function card(id: string, text: string, over: Partial<NoteView> = {}): NoteView {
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

export interface Lab {
  engine: Engine
  remote: MemoryRemote
  store: MemoryMobileStore
  clock: { now: number }
  publish: (notes: NoteView[]) => Promise<void>
}

export function lab(): Lab {
  const remote = new MemoryRemote()
  const store = new MemoryMobileStore()
  const clock = { now: new Date(2026, 10, 10, 10).getTime() }
  let n = 0
  const engine = createEngine({
    store,
    createRemote: () => remote,
    scheduler: () => new FakeScheduler(),
    newId: () => `ID${String(++n).padStart(4, '0')}`,
    now: () => new Date(clock.now)
  })
  async function publish(notes: NoteView[]) {
    const snapshot = buildSnapshot({
      notes,
      blocks: [
        { id: 'B1', name: 'Biologia', position: { x: 0, y: 0 }, color: 'blue' },
        { id: 'B2', name: 'História', position: { x: 0, y: 0 }, color: 'red' }
      ],
      cards: notes.map((c) => ({
        id: c.id,
        addedAt: '2026-11-03T08:00:00.000Z',
        suspended: false,
        buriedUntil: null
      })),
      settings: DEFAULT_STUDY_SETTINGS,
      now: new Date(clock.now)
    })
    await uploadDeck(remote, snapshot, CONFIG.passphrase, null)
  }
  return { engine, remote, store, clock, publish }
}

export const sampleCards = [
  card('A', 'Qual é a organela da respiração?\n---\nA **mitocôndria**', { categoryIds: ['B1'] }),
  card('B', 'A capital da França é {{c1::Paris}}.', { categoryIds: ['B1'] }),
  card('C', 'Quando caiu Roma?\n---\nEm 476', { categoryIds: ['B2'] })
]
