// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadSections, saveSections } from './sectionPrefs'

beforeEach(() => localStorage.clear())

describe('sections chosen for review (this machine, per folder)', () => {
  it('starts with every section (null)', () => {
    expect(loadSections('/notas')).toBeNull()
  })

  it('remembers the choice of each folder separately', () => {
    saveSections('/notas', ['BIO', 'HIS'])
    saveSections('/trabalho', ['X'])

    expect(loadSections('/notas')).toEqual(['BIO', 'HIS'])
    expect(loadSections('/trabalho')).toEqual(['X'])
  })

  it('saving null goes back to every section', () => {
    saveSections('/notas', ['BIO'])
    saveSections('/notas', null)
    expect(loadSections('/notas')).toBeNull()
  })

  it('ignores a broken or strange value instead of failing', () => {
    localStorage.setItem('note-plot:review-sections', '{quebrado')
    expect(loadSections('/notas')).toBeNull()
    localStorage.setItem('note-plot:review-sections', JSON.stringify({ '/notas': [1, 'BIO'] }))
    expect(loadSections('/notas')).toBeNull()
    localStorage.setItem('note-plot:review-sections', JSON.stringify({ '/notas': [] }))
    expect(loadSections('/notas')).toBeNull()
  })

  it('without storage, it still works (only for this session)', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('sem armazenamento')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('sem armazenamento')
    })
    expect(() => saveSections('/notas', ['BIO'])).not.toThrow()
    expect(loadSections('/notas')).toBeNull()
    spy.mockRestore()
    vi.restoreAllMocks()
  })
})
