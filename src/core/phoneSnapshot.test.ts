import { describe, expect, it } from 'vitest'
import type { NoteView } from './board'
import { contentHash } from './hash'
import type { Block, Review, StudyCardMeta, StudySettings } from './model'
import {
  buildSnapshot,
  isPhoneSnapshot,
  mergeReviews,
  parseSnapshot,
  snapshotFingerprint,
  snapshotNotes,
  snapshotCardMetas,
  type PhoneSnapshot
} from './phoneSnapshot'
import { DEFAULT_STUDY_SETTINGS } from './study'

function note(id: string, over: Partial<NoteView> = {}): NoteView {
  const text = over.text ?? `Pergunta ${id}?\n---\nResposta ${id}`
  return {
    id,
    fileName: `${id}.txt`,
    title: `Card ${id}`,
    text,
    hash: contentHash(text),
    words: 4,
    checks: null,
    position: { x: 1, y: 2 },
    categoryIds: [],
    tags: ['#x'],
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    color: null,
    icon: null,
    highlightDate: null,
    space: 'study',
    ...over
  }
}

const block = (id: string, name: string): Block => ({
  id,
  name,
  position: { x: 0, y: 0 },
  color: 'blue',
  space: 'study'
})

const meta = (id: string, over: Partial<StudyCardMeta> = {}): StudyCardMeta => ({
  id,
  addedAt: '2026-11-03T08:00:00.000Z',
  suspended: false,
  buriedUntil: null,
  ...over
})

const review = (id: string, noteId: string, at: string, over: Partial<Review> = {}): Review => ({
  id,
  noteId,
  at,
  rating: 3,
  durationMs: 4000,
  contentHash: 'h',
  installId: 'pc1',
  ...over
})

const NOW = new Date('2026-11-10T12:00:00.000Z')

function build(over: Partial<Parameters<typeof buildSnapshot>[0]> = {}): PhoneSnapshot {
  return buildSnapshot({
    notes: [note('A', { categoryIds: ['B1'] }), note('B')],
    blocks: [block('B1', 'Biologia'), block('B2', 'Vazio')],
    cards: [meta('A'), meta('B', { suspended: true })],
    reviews: [review('R1', 'A', '2026-11-04T09:00:00.000Z')],
    settings: DEFAULT_STUDY_SETTINGS,
    now: NOW,
    ...over
  })
}

describe('buildSnapshot', () => {
  it('keeps only Estudos notes, with their text, hash, blocks and card settings', () => {
    const snap = build({
      notes: [note('A', { categoryIds: ['B1'] }), note('N', { space: 'notes' })]
    })

    expect(snap.cards.map((c) => c.id)).toEqual(['A'])
    expect(snap.cards[0]).toMatchObject({
      id: 'A',
      title: 'Card A',
      text: 'Pergunta A?\n---\nResposta A',
      blockIds: ['B1'],
      suspended: false,
      buriedUntil: null,
      addedAt: '2026-11-03T08:00:00.000Z'
    })
    expect(snap.cards[0]?.hash).toBe(contentHash('Pergunta A?\n---\nResposta A'))
  })

  it('carries only the blocks that cards use', () => {
    const snap = build()

    expect(snap.blocks).toEqual([{ id: 'B1', name: 'Biologia' }])
  })

  it('carries suspension and burying from the card settings', () => {
    const snap = build({
      cards: [
        meta('A', { buriedUntil: '2026-11-11T05:00:00.000Z' }),
        meta('B', { suspended: true })
      ]
    })

    expect(snap.cards.find((c) => c.id === 'A')?.buriedUntil).toBe('2026-11-11T05:00:00.000Z')
    expect(snap.cards.find((c) => c.id === 'B')?.suspended).toBe(true)
  })

  it('falls back to the note creation date when the card settings do not exist yet', () => {
    const snap = build({ cards: [] })

    expect(snap.cards[0]).toMatchObject({ suspended: false, addedAt: '2026-11-01T10:00:00.000Z' })
  })

  it('drops reviews of notes that are not cards (deleted or moved out of Estudos)', () => {
    const snap = build({
      reviews: [
        review('R1', 'A', '2026-11-04T09:00:00.000Z'),
        review('R2', 'GONE', '2026-11-04T09:00:00.000Z')
      ]
    })

    expect(snap.reviews.map((r) => r.id)).toEqual(['R1'])
  })

  it('carries the study settings and the creation time', () => {
    const settings: StudySettings = { ...DEFAULT_STUDY_SETTINGS, newPerDay: 7, retention: 0.85 }
    const snap = build({ settings })

    expect(snap.settings).toEqual(settings)
    expect(snap.createdAt).toBe(NOW.toISOString())
    expect(snap.version).toBe(1)
  })

  it('does not alias the inputs: mutating the snapshot leaves the notes alone', () => {
    const notes = [note('A', { categoryIds: ['B1'] })]
    const snap = build({ notes })

    snap.cards[0]?.blockIds.push('X')

    expect(notes[0]?.categoryIds).toEqual(['B1'])
  })
})

describe('snapshotFingerprint', () => {
  it('is the same for the same content, whatever the input order or the clock', () => {
    const a = build({ now: new Date('2026-11-10T12:00:00.000Z') })
    const b = build({
      now: new Date('2026-12-01T00:00:00.000Z'),
      notes: [note('B'), note('A', { categoryIds: ['B1'] })],
      cards: [meta('B', { suspended: true }), meta('A')]
    })

    expect(snapshotFingerprint(a)).toBe(snapshotFingerprint(b))
  })

  it('changes when a card text, a review, a block name or a setting changes', () => {
    const base = snapshotFingerprint(build())

    expect(
      snapshotFingerprint(
        build({ notes: [note('A', { text: 'outro', categoryIds: ['B1'] }), note('B')] })
      )
    ).not.toBe(base)
    expect(snapshotFingerprint(build({ reviews: [] }))).not.toBe(base)
    expect(snapshotFingerprint(build({ blocks: [block('B1', 'Bio')] }))).not.toBe(base)
    expect(
      snapshotFingerprint(build({ settings: { ...DEFAULT_STUDY_SETTINGS, newPerDay: 3 } }))
    ).not.toBe(base)
  })
})

describe('parseSnapshot / isPhoneSnapshot', () => {
  it('round-trips through JSON', () => {
    const snap = build()

    expect(parseSnapshot(JSON.stringify(snap))).toEqual(snap)
  })

  it('rejects broken JSON, wrong versions and wrong shapes with null (never throws)', () => {
    const snap = build()
    for (const bad of [
      '',
      'não é json',
      'null',
      '[]',
      JSON.stringify({ ...snap, version: 2 }),
      JSON.stringify({ ...snap, cards: 'x' }),
      JSON.stringify({ ...snap, cards: [{ id: 'A' }] }),
      JSON.stringify({ ...snap, reviews: [{ id: 'R' }] }),
      JSON.stringify({ ...snap, settings: { retention: 'alta' } }),
      JSON.stringify({ ...snap, blocks: [{ id: 1 }] })
    ]) {
      expect(parseSnapshot(bad)).toBeNull()
    }
  })

  it('isPhoneSnapshot accepts an empty deck', () => {
    expect(isPhoneSnapshot(build({ notes: [], cards: [], reviews: [] }))).toBe(true)
  })
})

describe('what the phone derives from a snapshot', () => {
  it('snapshotNotes gives NoteViews of the Estudos space that the study service can queue', () => {
    const notes = snapshotNotes(build())

    expect(notes.map((n) => n.id)).toEqual(['A', 'B'])
    expect(notes[0]).toMatchObject({
      id: 'A',
      title: 'Card A',
      space: 'study',
      categoryIds: ['B1'],
      text: 'Pergunta A?\n---\nResposta A',
      hash: contentHash('Pergunta A?\n---\nResposta A')
    })
  })

  it('snapshotCardMetas gives the card settings back', () => {
    expect(snapshotCardMetas(build())).toEqual([meta('A'), meta('B', { suspended: true })])
  })
})

describe('mergeReviews', () => {
  it('is a union by id: nothing is lost, nothing is doubled', () => {
    const a = [
      review('R1', 'A', '2026-11-04T09:00:00.000Z'),
      review('R2', 'A', '2026-11-05T09:00:00.000Z')
    ]
    const b = [
      review('R2', 'A', '2026-11-05T09:00:00.000Z'),
      review('R3', 'B', '2026-11-06T09:00:00.000Z')
    ]

    expect(mergeReviews(a, b).map((r) => r.id)).toEqual(['R1', 'R2', 'R3'])
  })

  it('is order independent and idempotent', () => {
    const a = [review('R1', 'A', '2026-11-04T09:00:00.000Z')]
    const b = [
      review('R3', 'B', '2026-11-06T09:00:00.000Z'),
      review('R2', 'A', '2026-11-05T09:00:00.000Z')
    ]

    expect(mergeReviews(a, b)).toEqual(mergeReviews(b, a))
    expect(mergeReviews(mergeReviews(a, b), b)).toEqual(mergeReviews(a, b))
  })

  it('keeps the first copy when two reviews share an id (reviews are immutable)', () => {
    const first = review('R1', 'A', '2026-11-04T09:00:00.000Z', { rating: 1 })
    const second = review('R1', 'A', '2026-11-04T09:00:00.000Z', { rating: 4 })

    expect(mergeReviews([first], [second])).toEqual([first])
  })

  it('sorts by time, then id, so replay is deterministic on both devices', () => {
    const merged = mergeReviews(
      [review('R9', 'A', '2026-11-04T09:00:00.000Z')],
      [review('R1', 'A', '2026-11-04T09:00:00.000Z'), review('R0', 'A', '2026-11-03T09:00:00.000Z')]
    )

    expect(merged.map((r) => r.id)).toEqual(['R0', 'R1', 'R9'])
  })
})
