import { describe, expect, it } from 'vitest'
import type { StudyBadge } from '../../../core/studyService'
import { badgeLabel } from './badge'

const now = new Date(2026, 10, 10, 12)
const b = (status: StudyBadge['status'], over: Partial<StudyBadge> = {}): StudyBadge => ({
  status,
  phase: 'review',
  due: now.toISOString(),
  overdueDays: 0,
  changed: false,
  ...over
})

describe('badgeLabel', () => {
  it.each([
    [b('new'), 'Nova'],
    [b('due'), 'Para hoje'],
    [b('overdue', { overdueDays: 3 }), 'Atrasada · 3 d'],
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
