import { describe, expect, it } from 'vitest'
import {
  HISTORY_MAX_VERSIONS,
  HISTORY_MIN_INTERVAL_MS,
  parseVersionId,
  shouldSnapshot,
  versionHash,
  versionId,
  versionsToPrune
} from './history'
import { contentHash } from './hash'

const at = (iso: string) => new Date(iso)

describe('versionId', () => {
  it('is a file-safe name (Windows too) that sorts by date', () => {
    const a = versionId(at('2026-11-10T22:11:08.123Z'), 'a')
    const b = versionId(at('2026-11-10T22:11:09.000Z'), 'b')
    expect(a).toMatch(/^2026-11-10T22-11-08-123Z_[0-9a-f]+$/)
    expect(a).not.toMatch(/[:\\/*?"<>|]/)
    expect(a < b).toBe(true)
  })

  it('the same text at the same instant is the same version on any machine', () => {
    const when = at('2026-01-02T03:04:05.006Z')
    expect(versionId(when, 'x')).toBe(versionId(when, 'x'))
    expect(versionId(when, 'x')).not.toBe(versionId(when, 'y'))
  })

  it('round-trips the date and the hash', () => {
    const id = versionId(at('2026-01-02T03:04:05.006Z'), 'olá')
    expect(parseVersionId(id)).toEqual({ id, savedAt: '2026-01-02T03:04:05.006Z' })
    expect(versionHash(id)).toBe(contentHash('olá'))
  })

  it('a stray file name is not a version', () => {
    expect(parseVersionId('notas')).toBeNull()
    expect(parseVersionId('2026-13-40T99-99-99-999Z_ab')).toBeNull()
    expect(parseVersionId('2026-11-10T22-11-08-123Z_')).toBeNull()
    expect(parseVersionId('../2026-11-10T22-11-08-123Z_ab')).toBeNull()
    expect(versionHash('qualquer')).toBeNull()
  })
})

describe('shouldSnapshot', () => {
  const now = at('2026-11-10T12:00:00.000Z')
  const version = (minutesAgo: number, text: string) => {
    const savedAt = new Date(now.getTime() - minutesAgo * 60_000)
    return { id: versionId(savedAt, text), savedAt: savedAt.toISOString() }
  }

  it('keeps the first text ever overwritten', () => {
    expect(shouldSnapshot({ previous: 'a', next: 'b', latest: null, now })).toBe(true)
  })

  it('never keeps an empty text or an unchanged one', () => {
    expect(shouldSnapshot({ previous: '', next: 'b', latest: null, now })).toBe(false)
    expect(shouldSnapshot({ previous: ' \n ', next: 'b', latest: null, now })).toBe(false)
    expect(shouldSnapshot({ previous: 'a', next: 'a', latest: null, now, force: true })).toBe(false)
  })

  it('while typing (autosave every second) keeps nothing more', () => {
    expect(shouldSnapshot({ previous: 'ab', next: 'abc', latest: version(1, 'a'), now })).toBe(
      false
    )
  })

  it('keeps again once the last version is old enough', () => {
    const minutes = HISTORY_MIN_INTERVAL_MS / 60_000
    expect(
      shouldSnapshot({ previous: 'ab', next: 'abc', latest: version(minutes, 'a'), now })
    ).toBe(true)
  })

  it('restoring forces a version, even right after another', () => {
    expect(
      shouldSnapshot({ previous: 'ab', next: 'a', latest: version(0, 'x'), now, force: true })
    ).toBe(true)
  })

  it('does not repeat the text that is already the last version', () => {
    expect(
      shouldSnapshot({ previous: 'a', next: 'b', latest: version(600, 'a'), now, force: true })
    ).toBe(false)
  })
})

describe('versionsToPrune', () => {
  const versions = Array.from({ length: HISTORY_MAX_VERSIONS + 3 }, (_, i) => ({
    id: `v${i}`,
    savedAt: ''
  }))

  it('drops what goes past the limit, the oldest ones', () => {
    expect(versionsToPrune(versions).map((v) => v.id)).toEqual(['v30', 'v31', 'v32'])
  })

  it('drops nothing under the limit', () => {
    expect(versionsToPrune(versions.slice(0, 5))).toEqual([])
  })
})
