import { describe, expect, it } from 'vitest'
import { createUlid } from './ulid'

const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]{26}$/

describe('createUlid', () => {
  it('produces 26 Crockford base32 characters', () => {
    const ulid = createUlid()
    expect(ulid()).toMatch(CROCKFORD)
  })

  it('encodes time zero as ten zeros', () => {
    const ulid = createUlid(
      () => 0,
      () => 0
    )
    expect(ulid()).toBe('0'.repeat(26))
  })

  it('is deterministic with injected clock and random', () => {
    const a = createUlid(
      () => 1_700_000_000_000,
      () => 0.5
    )
    const b = createUlid(
      () => 1_700_000_000_000,
      () => 0.5
    )
    expect(a()).toBe(b())
  })

  it('sorts by creation time', () => {
    let t = 1_700_000_000_000
    const ulid = createUlid(() => t, Math.random)
    const first = ulid()
    t += 1
    const second = ulid()
    expect([second, first].sort()).toEqual([first, second])
  })

  it('does not repeat across many calls', () => {
    const ulid = createUlid()
    const ids = new Set(Array.from({ length: 1000 }, () => ulid()))
    expect(ids.size).toBe(1000)
  })
})
