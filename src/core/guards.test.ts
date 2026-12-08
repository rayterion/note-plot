import { describe, expect, it } from 'vitest'
import {
  isArea,
  isBlock,
  isLink,
  isNoteMeta,
  isReview,
  isStudyCardMeta,
  isStudySettings
} from './guards'

const meta = {
  id: 'n1',
  fileName: 'n1-a.txt',
  position: { x: 1, y: 2 },
  categoryId: null,
  tags: ['x'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

describe('isNoteMeta', () => {
  it('accepts a valid note meta', () => {
    expect(isNoteMeta(meta)).toBe(true)
    expect(isNoteMeta({ ...meta, categoryId: 'b1' })).toBe(true)
  })

  it('does not reject a note because of its highlight date (it reads as no date instead)', () => {
    expect(isNoteMeta({ ...meta, highlightDate: '2026-11-10' })).toBe(true)
    expect(isNoteMeta({ ...meta, highlightDate: null })).toBe(true)
    expect(isNoteMeta({ ...meta, highlightDate: 42 })).toBe(true)
  })

  it('accepts a note in several categories', () => {
    expect(isNoteMeta({ ...meta, categoryId: 'b1', categoryIds: ['b1', 'b2'] })).toBe(true)
    expect(isNoteMeta({ ...meta, categoryIds: [] })).toBe(true)
  })

  it.each([
    ['null', null],
    ['missing id', { ...meta, id: undefined }],
    ['bad position', { ...meta, position: { x: '1', y: 2 } }],
    ['bad tags', { ...meta, tags: [1] }],
    ['bad category', { ...meta, categoryId: 3 }],
    ['categories not a list', { ...meta, categoryIds: 'b1' }],
    ['bad category in the list', { ...meta, categoryIds: ['b1', 2] }],
    ['missing fileName', { ...meta, fileName: undefined }]
  ])('rejects %s', (_label, value) => {
    expect(isNoteMeta(value)).toBe(false)
  })
})

describe('isBlock', () => {
  const block = { id: 'b1', name: 'Casa', position: { x: 0, y: 0 }, color: '#fc0' }

  it('accepts a valid block', () => {
    expect(isBlock(block)).toBe(true)
  })

  it('rejects a block without name', () => {
    expect(isBlock({ ...block, name: undefined })).toBe(false)
  })
})

describe('isArea', () => {
  const area = { id: 'A1', name: 'Bio', rect: { x: 0, y: 0, w: 400, h: 300 }, color: '#7fb4ec' }

  it('accepts a valid area, with or without the optional fields', () => {
    expect(isArea(area)).toBe(true)
    expect(isArea({ ...area, space: 'study', collapsed: true })).toBe(true)
  })

  it('rejects an area without a name or a rect', () => {
    expect(isArea({ ...area, name: undefined })).toBe(false)
    expect(isArea({ ...area, rect: undefined })).toBe(false)
    expect(isArea({ ...area, rect: { x: 0, y: 0, w: 400 } })).toBe(false)
  })

  it('rejects a color that is not #rrggbb (it ends up in CSS)', () => {
    expect(isArea({ ...area, color: 'red; background: url(x)' })).toBe(false)
  })

  it('rejects empty or negative sizes and broken numbers', () => {
    expect(isArea({ ...area, rect: { x: 0, y: 0, w: 0, h: 300 } })).toBe(false)
    expect(isArea({ ...area, rect: { x: 0, y: 0, w: 400, h: -1 } })).toBe(false)
    expect(isArea({ ...area, rect: { x: Number.NaN, y: 0, w: 400, h: 300 } })).toBe(false)
  })

  it('rejects an unknown space or a non-boolean collapsed', () => {
    expect(isArea({ ...area, space: 'outro' })).toBe(false)
    expect(isArea({ ...area, collapsed: 'sim' })).toBe(false)
  })
})

describe('isLink', () => {
  it('accepts a valid link and rejects a broken one', () => {
    expect(isLink({ id: 'l1', fromNoteId: 'a', toNoteId: 'b' })).toBe(true)
    expect(isLink({ id: 'l1', fromNoteId: 'a' })).toBe(false)
  })
})

describe('isNoteMeta — style (Fase 6)', () => {
  const base = {
    id: 'n1',
    fileName: 'n1-a.txt',
    position: { x: 1, y: 2 },
    categoryId: null,
    tags: [],
    createdAt: '',
    updatedAt: ''
  }

  it('accepts metadata with or without color and icon', () => {
    expect(isNoteMeta(base)).toBe(true)
    expect(isNoteMeta({ ...base, color: 'azul', icon: 'prompt' })).toBe(true)
    expect(isNoteMeta({ ...base, color: null, icon: null })).toBe(true)
  })

  it('rejects a wrongly typed color or icon', () => {
    expect(isNoteMeta({ ...base, color: 3 })).toBe(false)
    expect(isNoteMeta({ ...base, icon: {} })).toBe(false)
  })
})

describe('study guards (Fase 7)', () => {
  it('isReview', () => {
    const r = {
      id: 'R',
      noteId: 'N',
      at: '2026',
      rating: 3,
      durationMs: 1,
      contentHash: 'h',
      installId: 'pc'
    }
    expect(isReview(r)).toBe(true)
    expect(isReview({ ...r, rating: 5 })).toBe(false)
    expect(isReview({ ...r, noteId: 1 })).toBe(false)
  })

  it('isStudyCardMeta', () => {
    const c = { id: 'N', addedAt: '2026', suspended: false, buriedUntil: null }
    expect(isStudyCardMeta(c)).toBe(true)
    expect(isStudyCardMeta({ ...c, suspended: 'não' })).toBe(false)
  })

  it('isStudySettings', () => {
    const s = { retention: 0.9, dayStartHour: 4, newPerDay: null, reviewsPerDay: 20 }
    expect(isStudySettings(s)).toBe(true)
    expect(isStudySettings({ ...s, retention: '90%' })).toBe(false)
  })
})
