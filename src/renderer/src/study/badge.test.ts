import { describe, expect, it } from 'vitest'
import type { StudyBadge } from '../../../core/studyService'
import { badgeLabel, badgeTitle } from './badge'

const now = new Date(2026, 10, 10, 12)
const b = (status: StudyBadge['status'], over: Partial<StudyBadge> = {}): StudyBadge => ({
  status,
  phase: 'review',
  due: now.toISOString(),
  overdueDays: 0,
  changed: false,
  nextIn: null,
  ...over
})

describe('badgeLabel', () => {
  it.each([
    [b('new', { nextIn: 'hoje' }), 'Nova · revisar hoje'],
    [b('new'), 'Nova'],
    [b('due'), 'Para hoje'],
    [b('overdue', { overdueDays: 3 }), 'Atrasada · 3 d'],
    [b('scheduled', { nextIn: '4 d' }), 'Próxima · em 4 d'],
    [b('scheduled', { nextIn: '2,1 m' }), 'Próxima · em 2,1 m'],
    [b('scheduled', { due: new Date(2026, 10, 14).toISOString() }), 'Próxima · 14/11'],
    [b('suspended'), 'Pausada'],
    [b('buried'), 'Adiada']
  ])('%o → %s', (badge, label) => {
    expect(badgeLabel(badge)).toBe(label)
  })

  it('flags notes that changed since the last review', () => {
    expect(badgeLabel(b('due', { changed: true }))).toBe('Para hoje · mudou')
  })
})

describe('badgeTitle', () => {
  it('a scheduled card keeps the exact date in the tooltip', () => {
    const due = new Date(2026, 10, 14, 9).toISOString()
    expect(badgeTitle(b('scheduled', { due, nextIn: '4 d' }))).toBe('Próxima revisão: 14/11/2026')
  })

  it('other states have no tooltip', () => {
    expect(badgeTitle(b('new', { nextIn: 'hoje' }))).toBeUndefined()
    expect(badgeTitle(b('due'))).toBeUndefined()
  })
})
