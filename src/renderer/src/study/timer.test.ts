import { describe, expect, it } from 'vitest'
import { WARN_AT_SECONDS, formatClock, timerState } from './timer'

describe('timerState', () => {
  it('counts down whole seconds, rounding up (shows 30 until a full second passes)', () => {
    expect(timerState(30, 0)).toEqual({ remaining: 30, phase: 'normal' })
    expect(timerState(30, 999)).toEqual({ remaining: 30, phase: 'normal' })
    expect(timerState(30, 1000)).toEqual({ remaining: 29, phase: 'normal' })
  })

  it('turns to warning at 10 seconds left, not before', () => {
    expect(WARN_AT_SECONDS).toBe(10)
    expect(timerState(30, 19_999).phase).toBe('normal') // 11 s left
    expect(timerState(30, 20_000)).toEqual({ remaining: 10, phase: 'warning' })
    expect(timerState(30, 29_001)).toEqual({ remaining: 1, phase: 'warning' })
  })

  it('expires at zero and never goes negative', () => {
    expect(timerState(30, 30_000)).toEqual({ remaining: 0, phase: 'expired' })
    expect(timerState(30, 95_000)).toEqual({ remaining: 0, phase: 'expired' })
  })

  it('a limit at or below 10 s is in warning from the start', () => {
    expect(timerState(8, 0)).toEqual({ remaining: 8, phase: 'warning' })
  })

  it('a clock that went backwards counts as no time elapsed', () => {
    expect(timerState(30, -5000)).toEqual({ remaining: 30, phase: 'normal' })
  })
})

describe('formatClock', () => {
  it('shows minutes and two-digit seconds', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(9)).toBe('0:09')
    expect(formatClock(30)).toBe('0:30')
    expect(formatClock(90)).toBe('1:30')
    expect(formatClock(600)).toBe('10:00')
  })
})
