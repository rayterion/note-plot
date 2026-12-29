// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyComfort, loadComfort, saveComfort } from './comfort'

beforeEach(() => localStorage.clear())

describe('night comfort (per machine)', () => {
  it('is medium by default and survives a reload', () => {
    expect(loadComfort()).toBe('medium')
    saveComfort('soft')
    expect(loadComfort()).toBe('soft')
  })

  it('a broken value counts as medium', () => {
    localStorage.setItem('note-plot:comfort', 'ofuscante')
    expect(loadComfort()).toBe('medium')
  })

  it('without storage it still works for this session', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const put = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(loadComfort()).toBe('medium')
    expect(() => saveComfort('strong')).not.toThrow()
    get.mockRestore()
    put.mockRestore()
  })

  it('reaches the CSS through data-comfort', () => {
    applyComfort('strong')
    expect(document.documentElement.dataset['comfort']).toBe('strong')
  })
})
