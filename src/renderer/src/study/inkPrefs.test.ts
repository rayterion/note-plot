// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadInkEnabled, saveInkEnabled } from './inkPrefs'

beforeEach(() => localStorage.clear())

describe('ink preference (per machine)', () => {
  it('comes on by default', () => {
    expect(loadInkEnabled()).toBe(true)
  })

  it('survives a reload', () => {
    saveInkEnabled(false)
    expect(loadInkEnabled()).toBe(false)
    saveInkEnabled(true)
    expect(loadInkEnabled()).toBe(true)
  })

  it('anything strange counts as on', () => {
    localStorage.setItem('note-plot:ink', 'talvez')
    expect(loadInkEnabled()).toBe(true)
  })

  it('without storage it still works for this session', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const put = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(loadInkEnabled()).toBe(true)
    expect(() => saveInkEnabled(false)).not.toThrow()
    get.mockRestore()
    put.mockRestore()
  })
})
