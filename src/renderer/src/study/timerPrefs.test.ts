// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_TIMER,
  MAX_TIMER_SECONDS,
  MIN_TIMER_SECONDS,
  isValidTimerSeconds,
  loadTimerPrefs,
  saveTimerPrefs
} from './timerPrefs'

beforeEach(() => localStorage.clear())

describe('review timer preference (per machine)', () => {
  it('comes on with 30 seconds by default', () => {
    expect(DEFAULT_TIMER).toEqual({ enabled: true, seconds: 30 })
    expect(loadTimerPrefs()).toEqual(DEFAULT_TIMER)
  })

  it('survives a reload', () => {
    saveTimerPrefs({ enabled: false, seconds: 45 })
    expect(loadTimerPrefs()).toEqual({ enabled: false, seconds: 45 })
    saveTimerPrefs({ enabled: true, seconds: 120 })
    expect(loadTimerPrefs()).toEqual({ enabled: true, seconds: 120 })
  })

  it('garbage in storage falls back to the default', () => {
    localStorage.setItem('note-plot:review-timer', 'não é json')
    expect(loadTimerPrefs()).toEqual(DEFAULT_TIMER)
    localStorage.setItem('note-plot:review-timer', '[1,2]')
    expect(loadTimerPrefs()).toEqual(DEFAULT_TIMER)
  })

  it('keeps a valid field when the other one is broken', () => {
    localStorage.setItem('note-plot:review-timer', JSON.stringify({ enabled: false, seconds: -3 }))
    expect(loadTimerPrefs()).toEqual({ enabled: false, seconds: 30 })
    localStorage.setItem('note-plot:review-timer', JSON.stringify({ enabled: 'x', seconds: 50 }))
    expect(loadTimerPrefs()).toEqual({ enabled: true, seconds: 50 })
  })

  it('accepts only whole seconds within the range', () => {
    expect(isValidTimerSeconds(MIN_TIMER_SECONDS)).toBe(true)
    expect(isValidTimerSeconds(MAX_TIMER_SECONDS)).toBe(true)
    expect(isValidTimerSeconds(MIN_TIMER_SECONDS - 1)).toBe(false)
    expect(isValidTimerSeconds(MAX_TIMER_SECONDS + 1)).toBe(false)
    expect(isValidTimerSeconds(12.5)).toBe(false)
    expect(isValidTimerSeconds(Number.NaN)).toBe(false)
  })

  it('without storage it still works for this session', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const put = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(loadTimerPrefs()).toEqual(DEFAULT_TIMER)
    expect(() => saveTimerPrefs({ enabled: false, seconds: 10 })).not.toThrow()
    get.mockRestore()
    put.mockRestore()
  })
})
